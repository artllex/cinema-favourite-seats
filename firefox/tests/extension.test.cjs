const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', 'extension');
const context = { structuredClone, console, Blob };
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'storage.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'backup.js'), 'utf8'), context);

function mock(initial = {}) {
    const data = structuredClone(initial);
    const listeners = [];
    let fail = false;
    const emit = changes => listeners.forEach(fn => fn(changes, 'local'));
    const storage = { onChanged: { addListener: fn => listeners.push(fn) }, local: {
        async get(key) { return structuredClone(key === null ? data : Object.hasOwn(data, key) ? { [key]: data[key] } : {}); },
        async set(values) {
            if (fail) throw new Error('disk full');
            for (const [key, value] of Object.entries(values)) { data[key] = structuredClone(value); emit({ [key]: { newValue: value } }); }
        },
        async remove(key) { if (fail) throw new Error('disk full'); delete data[key]; emit({ [key]: {} }); }
    } };
    return { storage, data, emit, fail: value => { fail = value; } };
}

test('manifest declares a standalone restricted Firefox extension', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
    assert.equal(manifest.name, '__MSG_extensionName__');
    assert.equal(manifest.manifest_version, 3);
    assert.deepEqual(manifest.permissions, ['storage']);
    assert.ok(manifest.browser_specific_settings.gecko.id);
    assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.required, ['none']);
    assert.ok(!manifest.host_permissions.includes('<all_urls>'));
    for (const file of manifest.content_scripts[0].js) assert.ok(fs.existsSync(path.join(root, file)));
    for (const file of fs.readdirSync(root).filter(file => file.endsWith('.js'))) new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file });
    const content = fs.readFileSync(path.join(root, 'content.js'), 'utf8');
    assert.doesNotMatch(content, /GM_|unsafeWindow|window\.CinemaSeats/);
    assert.equal((content.match(/function init(?:KNH|CinemaCity|CinemaOne|Helios|IKM|Museum1939|GCF|Spektrum|Multikino)\(/g) || []).length, 9);
});

test('initializes native cache and preserves read defaults and object isolation', async () => {
    const m = mock({ key: { seat: 2 } });
    const store = await context.SeatKeeperStorage(m.storage, assert.fail);
    assert.equal(store.get('missing', 7), 7);
    store.get('key').seat = 3;
    assert.equal(store.get('key').seat, 2);
});

test('ordered writes persist and immediate reads see the latest choice', async () => {
    const m = mock();
    const store = await context.SeatKeeperStorage(m.storage, assert.fail);
    store.set('seat', 'first'); store.set('seat', 'second');
    assert.equal(store.get('seat'), 'second');
    await store.flush();
    assert.equal(m.data.seat, 'second');
    assert.equal(store.get('seat'), 'second');
    store.remove('seat'); await store.flush();
    assert.equal(store.get('seat', 'none'), 'none');
    assert.ok(!Object.hasOwn(m.data, 'seat'));
});

test('storage errors restore the persisted value and later saves still work', async () => {
    const m = mock({ seat: 'old' }); const errors = [];
    const store = await context.SeatKeeperStorage(m.storage, error => errors.push(error.message));
    m.fail(true); store.set('seat', 'lost'); await store.flush();
    assert.equal(store.get('seat'), 'old'); assert.deepEqual(errors, ['disk full']);
    m.fail(false); store.set('seat', 'new'); await store.flush();
    assert.equal(store.get('seat'), 'new');
});

test('receives other tab changes and deletion', async () => {
    const m = mock(); const store = await context.SeatKeeperStorage(m.storage, assert.fail);
    await m.storage.local.set({ seat: 'external' });
    assert.equal(store.get('seat'), 'external');
    await m.storage.local.remove('seat'); assert.equal(store.get('seat'), undefined);
});

test('does not lose a storage event received during initial loading', async () => {
    const m = mock(); let resolve;
    m.storage.local.get = () => new Promise(done => { resolve = done; });
    const ready = context.SeatKeeperStorage(m.storage, assert.fail);
    m.emit({ seat: { newValue: 'recent' } }); resolve({ seat: 'stale' });
    const store = await ready; assert.equal(store.get('seat'), 'recent');
});

test('imports a userscript 10.2 backup across cinema namespaces and exports it again', () => {
    const settings = [
        { key: 'cinemaSeats.multikino.gdansk.room.2.vip', value: 'seat-example-vip' },
        { key: 'cinemaSeats.multikino.wroclaw.pasazGrunwaldzki.room.11.regular', value: 'seat-example-regular' },
        ...['knh', 'cinemacity-gdansk', 'helios-forum', 'cinemaone', 'gcf', 'ikm', 'museum1939', 'spektrum'].map(site =>
            ({ key: `cinemaSeats.calibration.v1.${site}.room.2`, value: JSON.stringify([{ row: 'VI', seat: 4 }]) }))
    ];
    const data = { unrelated: true };
    const api = context.createSettingsBackup({ list: () => Object.keys(data), get: key => data[key], set: (key, value) => { data[key] = value; }, remove: key => { delete data[key]; } });
    const backup = JSON.stringify({ format: 'CinemaFavouriteSeatsSettings', version: 1, scriptVersion: '10.2', settings });
    assert.equal(api.importText(backup, () => true).count, settings.length);
    assert.equal(data.unrelated, true);
    const exported = JSON.parse(api.exportText());
    assert.equal(exported.scriptVersion, '1.1.0');
    assert.deepEqual(exported.settings.sort((a, b) => a.key.localeCompare(b.key)), settings.sort((a, b) => a.key.localeCompare(b.key)));
    assert.throws(() => api.importText('{"format":"bad"}', () => true));
});
