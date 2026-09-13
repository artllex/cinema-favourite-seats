const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'cinema-favourite-seats.user.js'), 'utf8');
const universal = (site, room) => `cinemaSeats.calibration.v1.${site}.room.${room}`;
const seatKey = 'cinemaSeats.multikino.gdansk.room.2.vip';
const otherSeatKey = 'cinemaSeats.multikino.wroclaw.pasazGrunwaldzki.room.11.regular';
const legacyKey = 'cinemaFavouriteSeats_multikinoGdansk';
const settings = {
    [seatKey]: 'seat-19-9-16',
    [otherSeatKey]: 'seat-11-4-12',
    [legacyKey]: { '3': { vip: 'seat-14-4-17', regular: 'seat-16-3-15' } },
};
for (const site of ['knh', 'cinemacity-gdansk', 'cinemaone', 'helios-forum', 'ikm', 'museum1939', 'gcf', 'spektrum']) {
    settings[universal(site, site === 'ikm' || site === 'museum1939' ? 'main' : '2')] =
        JSON.stringify([{ row: 'VIII', seat: 9 }, { row: 7, seat: 10 }]);
}

function harness(initial = {}) {
    const values = new Map(Object.entries(structuredClone(initial)));
    const menus = new Map();
    const alerts = [];
    const elements = [];
    const blobs = [];
    let confirmResult = true;
    let writes = 0;
    let failAt = -1;
    const context = {
        location: { hostname: 'example.test' }, Blob, console,
        alert: text => alerts.push(text), confirm: () => confirmResult,
        setTimeout: callback => { callback(); },
        URL: { createObjectURL: blob => { blobs.push(blob); return 'blob:backup'; }, revokeObjectURL() {} },
        GM_listValues: () => [...values.keys()],
        GM_getValue: key => values.get(key),
        GM_setValue: (key, value) => {
            writes++;
            if (writes === failAt) throw new Error('Simulated storage failure');
            values.set(key, structuredClone(value));
        },
        GM_deleteValue: key => values.delete(key),
        GM_registerMenuCommand: (label, callback) => menus.set(label, callback),
        document: {
            body: { appendChild() {} },
            createElement(tag) {
                const element = { tag, listeners: {},
                    addEventListener(event, callback) { this.listeners[event] = callback; },
                    click() { this.clicked = true; }, remove() { this.removed = true; }
                };
                elements.push(element);
                return element;
            }
        }
    };
    vm.runInNewContext(source.replace('installSettingsBackup();',
        'globalThis.backupFactory = createSettingsBackup; installSettingsBackup();'), context);
    const api = context.backupFactory({
        list: context.GM_listValues, get: context.GM_getValue,
        set: context.GM_setValue, remove: context.GM_deleteValue
    });
    return { api, values, menus, alerts, elements, blobs,
        failAt: number => { failAt = number; },
        confirm: value => { confirmResult = value; },
        writes: () => writes
    };
}

const importDocument = settings => JSON.stringify({ format: 'CinemaFavouriteSeatsSettings', version: 1, settings });

test('complete cross-cinema round trip preserves types, room IDs, both Multikino profiles and legacy settings', () => {
    const exported = harness({ ...settings, unrelated: 'keep private' }).api.exportText();
    const document = JSON.parse(exported);
    assert.equal(document.scriptVersion, '10.2');
    assert.equal(document.settings.length, Object.keys(settings).length);
    assert.ok(!exported.includes('keep private'));
    const destination = harness();
    destination.api.importText(exported, () => true);
    assert.deepEqual(Object.fromEntries(destination.values), settings);
});

test('merge overwrites only supplied settings and reports conflicts', () => {
    const h = harness({ [seatKey]: 'seat-old', [otherSeatKey]: 'seat-keep', unrelated: 42 });
    let summary;
    h.api.importText(importDocument([{ key: seatKey, value: 'seat-new' }]), result => {
        summary = result; return true;
    });
    assert.equal(summary.count, 1);
    assert.equal(summary.overwritten, 1);
    assert.deepEqual(Object.fromEntries(h.values), { [seatKey]: 'seat-new', [otherSeatKey]: 'seat-keep', unrelated: 42 });
});

test('cancelled import and empty backups never write', () => {
    const h = harness(settings);
    assert.equal(h.api.importText(h.api.exportText(), () => false).cancelled, true);
    assert.equal(h.api.importText(importDocument([]), () => { throw new Error('Unexpected confirmation'); }).count, 0);
    assert.equal(h.writes(), 0);
});

test('validates the entire file before changing any setting', () => {
    const invalidDocuments = [
        '{', '{}', JSON.stringify({ format: 'CinemaFavouriteSeatsSettings', version: 2, settings: [] }),
        importDocument([{ key: seatKey, value: 'seat-valid' }, { key: 'unrelated', value: 'x' }]),
        importDocument([{ key: seatKey, value: 'seat-valid' }, { key: seatKey, value: 'seat-duplicate' }]),
        importDocument([{ key: universal('ikm', 'main'), value: '[{}]' }]),
        importDocument([{ key: universal('ikm', 'main'), value: 'not JSON' }]),
        importDocument([{ key: seatKey, value: '<script>' }]),
        importDocument([{ key: legacyKey, value: { bad: { vip: 'seat-a' } } }]),
        importDocument([{ key: legacyKey, value: '{"__proto__":{}}' }]),
        ' '.repeat(5 * 1024 * 1024 + 1)
    ];
    for (const document of invalidDocuments) {
        const h = harness(settings);
        assert.throws(() => h.api.importText(document, () => true));
        assert.equal(h.writes(), 0);
        assert.deepEqual(Object.fromEntries(h.values), settings);
    }
});

test('rolls back overwritten and newly created keys after storage failure', () => {
    const h = harness({ [seatKey]: 'seat-before', unrelated: 'untouched' });
    h.failAt(3);
    assert.throws(() => h.api.importText(importDocument([
        { key: seatKey, value: 'seat-after' },
        { key: otherSeatKey, value: 'seat-new' },
        { key: universal('knh', '1'), value: [{ row: 12, seat: 18 }] }
    ]), () => true), /przywrócono poprzednie/);
    assert.deepEqual(Object.fromEntries(h.values), { [seatKey]: 'seat-before', unrelated: 'untouched' });
});

test('accepts BOM, object calibrations and legacy JSON strings without changing their representation', () => {
    const values = { [universal('knh', '1')]: [{ row: 12, seat: 18 }],
        [legacyKey]: JSON.stringify({ '2': { vip: 'seat-19-9-16' } }) };
    const h = harness();
    h.api.importText('\uFEFF' + harness(values).api.exportText(), () => true);
    assert.deepEqual(Object.fromEntries(h.values), values);
});

test('export menu downloads a usable JSON backup', async () => {
    const h = harness(settings);
    assert.equal(h.menus.size, 2);
    [...h.menus.values()][0]();
    assert.equal(h.blobs.length, 1);
    assert.match(h.elements[0].download, /^cinema-favourite-seats-settings-.*\.json$/);
    assert.ok(h.elements[0].clicked && h.elements[0].removed);
    const destination = harness();
    destination.api.importText(await h.blobs[0].text(), () => true);
    assert.deepEqual(Object.fromEntries(destination.values), settings);
});

test('import menu handles a file, reports success and releases the picker', async () => {
    const h = harness();
    [...h.menus.values()][1]();
    const picker = h.elements.at(-1);
    const file = new Blob([harness(settings).api.exportText()]);
    picker.files = [file];
    await picker.listeners.change();
    assert.deepEqual(Object.fromEntries(h.values), settings);
    assert.match(h.alerts.at(-1), /Odśwież otwarte strony kin/);
    assert.ok(picker.removed);
    [...h.menus.values()][1]();
    assert.equal(h.elements.length, 2);
});

test('cancelling file selection allows another import', () => {
    const h = harness();
    const open = [...h.menus.values()][1];
    open();
    h.elements.at(-1).listeners.cancel();
    open();
    assert.equal(h.elements.length, 2);
    assert.equal(h.writes(), 0);
});

test('empty storage gives an explanation instead of an empty download', () => {
    const h = harness();
    [...h.menus.values()][0]();
    assert.equal(h.blobs.length, 0);
    assert.match(h.alerts[0], /Brak zapisanych ustawień/);
});
