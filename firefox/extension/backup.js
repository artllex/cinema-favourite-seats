'use strict';
const SCRIPT_VERSION = '1.1.0';
function createSettingsBackup(storage) {
    const format = 'CinemaFavouriteSeatsSettings';
    const maxBytes = 5 * 1024 * 1024;
    const legacyKey = 'cinemaFavouriteSeats_multikinoGdansk';

    function isSettingsKey(key) {
        return typeof key === 'string' && key.length <= 500 && (
            /^cinemaSeats\.calibration\.v1\.[a-z0-9ąćęłńóśźż_-]+\.room\.[a-z0-9ąćęłńóśźż_-]+$/i.test(key)
            || /^cinemaSeats\.multikino\.(gdansk|wroclaw\.pasazGrunwaldzki)\.room\.\d+\.(vip|regular)$/.test(key)
            || key === legacyKey
        );
    }

    function isRecord(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function checkObject(value, depth = 0) {
        if (depth > 12) throw new Error('Zbyt głęboko zagnieżdżone dane.');
        if (!value || typeof value !== 'object') return;
        for (const key of Object.keys(value)) {
            if (['__proto__', 'constructor', 'prototype'].includes(key)) {
                throw new Error('Niedozwolone pole w pliku ustawień.');
            }
            checkObject(value[key], depth + 1);
        }
    }

    function isSeatLabel(value) {
        return (typeof value === 'string' && value.trim().length > 0 && value.length <= 160)
            || (Number.isSafeInteger(value) && value >= 0);
    }

    function validateEntry(entry) {
        if (!isRecord(entry) || !isSettingsKey(entry.key)
            || !Object.hasOwn(entry, 'value')) {
            throw new Error('Nieprawidłowy wpis ustawień lub nieznany klucz.');
        }
        const value = typeof entry.value === 'string'
            && (entry.key.includes('.calibration.') || entry.key === legacyKey)
            ? JSON.parse(entry.value) : entry.value;
        checkObject(value);
        if (entry.key.includes('.calibration.')) {
            if (!Array.isArray(value) || !value.length || value.length > 100
                || !value.every(seat => isRecord(seat)
                    && isSeatLabel(seat.row) && isSeatLabel(seat.seat))) {
                throw new Error('Nieprawidłowa lista miejsc: ' + entry.key);
            }
        } else if (entry.key === legacyKey) {
            if (!isRecord(value) || !Object.entries(value).every(([room, seats]) =>
                /^\d+$/.test(room) && isRecord(seats)
                && Object.entries(seats).every(([type, seat]) =>
                    ['vip', 'regular'].includes(type)
                    && typeof seat === 'string' && /^seat-[\w-]+$/.test(seat)))) {
                throw new Error('Nieprawidłowe starsze ustawienia Multikina.');
            }
        } else if (typeof value !== 'string' || !/^seat-[\w-]+$/.test(value)) {
            throw new Error('Nieprawidłowy identyfikator fotela: ' + entry.key);
        }
    }

    function parse(text) {
        if (typeof text !== 'string' || new Blob([text]).size > maxBytes) {
            throw new Error('Plik ustawień jest zbyt duży (maksymalnie 5 MB).');
        }
        const backup = JSON.parse(text.replace(/^\uFEFF/, ''));
        if (!isRecord(backup) || backup.format !== format || backup.version !== 1
            || !Array.isArray(backup.settings) || backup.settings.length > 10000) {
            throw new Error('Nieobsługiwany format lub wersja kopii ustawień.');
        }
        const keys = new Set();
        for (const entry of backup.settings) {
            validateEntry(entry);
            if (keys.has(entry.key)) throw new Error('Powtórzony klucz: ' + entry.key);
            keys.add(entry.key);
        }
        return backup;
    }

    function exportText() {
        const settings = storage.list().filter(isSettingsKey).sort()
            .map(key => ({ key, value: storage.get(key) }));
        const text = JSON.stringify({
            format, version: 1, scriptVersion: SCRIPT_VERSION,
            exportedAt: new Date().toISOString(), settings
        }, null, 2);
        // Każda wygenerowana kopia musi nadawać się do ponownego importu.
        parse(text);
        return text;
    }

    function importText(text, confirmImport) {
        const backup = parse(text);
        if (!backup.settings.length) return { count: 0, cancelled: false };
        const existing = new Set(storage.list());
        const previous = backup.settings.map(({ key }) => ({
            key, exists: existing.has(key), value: storage.get(key)
        }));
        const overwritten = previous.filter(entry => entry.exists).length;
        if (!confirmImport({ count: backup.settings.length, overwritten })) {
            return { count: 0, cancelled: true };
        }
        let attempted = 0;
        try {
            for (const { key, value } of backup.settings) {
                attempted++;
                storage.set(key, value);
                if (JSON.stringify(storage.get(key)) !== JSON.stringify(value)) {
                    throw new Error('Nie udało się zweryfikować zapisu: ' + key);
                }
            }
        } catch (error) {
            const failures = [];
            for (const entry of previous.slice(0, attempted).reverse()) {
                try {
                    if (entry.exists) storage.set(entry.key, entry.value);
                    else storage.remove(entry.key);
                } catch (_) { failures.push(entry.key); }
            }
            if (failures.length) {
                throw new Error('Import przerwany. Nie udało się przywrócić części ustawień: '
                    + failures.join(', ') + '. Przywróć je z wcześniejszej kopii.');
            }
            throw new Error('Import przerwany; przywrócono poprzednie ustawienia. ' + error.message);
        }
        return { count: backup.settings.length, cancelled: false };
    }

    return { exportText, importText, maxBytes };
}
