'use strict';
const $ = id => document.getElementById(id);
let snapshot = {};
let draft = null;
let busy = false;
const names = { knh: 'Kino Nowe Horyzonty', cinemaone: 'Cinema One', ikm: 'Instytut Kultury Miejskiej', museum1939: 'Muzeum II Wojny Światowej', gcf: 'Gdyńskie Centrum Filmowe', spektrum: 'Kino Spektrum' };
function notice(text, error = false) { $('notice').textContent = text; $('notice').classList.toggle('error', error); }
function toolkit(values) {
    const copy = structuredClone(values);
    return createSettingsBackup({ list: () => Object.keys(copy), get: key => copy[key],
        set: (key, value) => { copy[key] = value; }, remove: key => { delete copy[key]; } });
}
function describe(key, value) {
    if (key === 'cinemaFavouriteSeats_multikinoGdansk') return ['Multikino Gdańsk · starsze ustawienia', JSON.stringify(value)];
    const universal = key.match(/^cinemaSeats\.calibration\.v1\.(.+)\.room\.(.+)$/);
    if (universal) {
        const site = universal[1];
        const name = names[site] || site.replace(/^helios-/, 'Helios · ').replace(/^cinemacity-/, 'Cinema City · ');
        const seats = typeof value === 'string' ? JSON.parse(value) : value;
        return [name + ' · sala ' + universal[2], seats.map((seat, index) =>
            (index ? 'Alternatywne' : 'Ulubione') + ': rząd ' + seat.row + ', miejsce ' + seat.seat).join('  /  ')];
    }
    const multi = key.match(/^cinemaSeats\.multikino\.(.+)\.room\.(\d+)\.(vip|regular)$/);
    return multi ? ['Multikino ' + (multi[1] === 'gdansk' ? 'Gdańsk' : 'Wrocław Pasaż Grunwaldzki') + ' · sala ' + multi[2],
        (multi[3] === 'vip' ? 'VIP' : 'Zwykłe') + ': ' + value] : [key, JSON.stringify(value)];
}
function render() {
    const records = JSON.parse(toolkit(snapshot).exportText()).settings;
    $('count').textContent = 'Zapisanych wpisów: ' + records.length;
    const query = $('search').value.toLocaleLowerCase('pl');
    const fragment = document.createDocumentFragment();
    let shown = 0;
    for (const { key, value } of records) {
        const [title, details] = describe(key, value);
        if (!(title + ' ' + details).toLocaleLowerCase('pl').includes(query)) continue;
        const row = document.createElement('div'); row.className = 'saved-row';
        const heading = document.createElement('strong'); heading.textContent = title;
        const detail = document.createElement('span'); detail.textContent = details;
        row.append(heading, detail); fragment.append(row); shown++;
    }
    if (!shown) { const empty = document.createElement('p'); empty.textContent = records.length ? 'Brak wyników.' : 'Jeszcze nie masz własnych zapisów. Ustaw miejsca klawiszem F8 albo zaimportuj kopię.'; fragment.append(empty); }
    $('list').replaceChildren(fragment);
}
async function refresh() { snapshot = await browser.storage.local.get(null); render(); }
function cancelDraft() { draft = null; $('preview').hidden = true; $('file').value = ''; }
async function run(action) {
    if (busy) return;
    busy = true;
    document.querySelectorAll('button').forEach(button => { button.disabled = true; });
    try { await action(); } catch (error) { notice(error.message, true); }
    finally { busy = false; document.querySelectorAll('button').forEach(button => { button.disabled = false; }); }
}
$('export').addEventListener('click', () => run(async () => {
    await refresh();
    const text = toolkit(snapshot).exportText();
    if (!JSON.parse(text).settings.length) { notice('Brak własnych ustawień do eksportu. Domyślne miejsca są wbudowane w rozszerzenie.'); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url;
    link.download = 'seatkeeper-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    notice('Plik kopii został przygotowany do pobrania.');
}));
$('import').addEventListener('click', () => { $('file').value = ''; $('file').click(); });
$('file').addEventListener('change', () => run(async () => {
    const file = $('file').files[0]; if (!file) return;
    cancelDraft();
    if (file.size > 5 * 1024 * 1024) throw new Error('Plik jest za duży. Maksymalny rozmiar to 5 MB.');
    const text = await file.text(); await refresh();
    let summary;
    toolkit(snapshot).importText(text, value => { summary = value; return false; });
    if (!summary) { notice('Plik nie zawiera zapisanych ustawień. Niczego nie zmieniono.'); return; }
    draft = { text, baseline: JSON.stringify(snapshot) };
    $('summary').textContent = 'Wpisów w pliku: ' + summary.count + '. Istniejących wpisów do nadpisania: ' + summary.overwritten + '.';
    $('preview').hidden = false; $('apply').focus();
    notice('Plik jest poprawny. Sprawdź podsumowanie i zatwierdź import.');
}));
$('apply').addEventListener('click', () => run(async () => {
    if (!draft) return;
    const current = await browser.storage.local.get(null);
    if (JSON.stringify(current) !== draft.baseline) {
        cancelDraft(); await refresh(); throw new Error('Ustawienia zmieniły się od przygotowania podglądu. Wybierz plik ponownie.');
    }
    // Validate against the current snapshot before the single native storage write.
    toolkit(current).importText(draft.text, () => true);
    const entries = JSON.parse(draft.text.replace(/^\uFEFF/, '')).settings;
    const changes = Object.fromEntries(entries.map(({ key, value }) => [key, value]));
    await browser.storage.local.set(changes);
    cancelDraft(); await refresh();
    notice('Ustawienia zapisane. Odśwież otwarte strony kin, aby zastosować nowy wybór miejsc.');
}));
$('cancel').addEventListener('click', () => { cancelDraft(); notice('Import anulowany.'); });
$('search').addEventListener('input', () => { try { render(); } catch (error) { notice(error.message, true); } });
browser.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local' && !busy) refresh().catch(error => notice(error.message, true));
});
refresh().catch(error => notice('Nie udało się wczytać ustawień: ' + error.message, true));
