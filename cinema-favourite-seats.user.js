// ==UserScript==
// @name         Cinema Favourite Seats
// @namespace    cinema-favourite-seats
// @version      10.2
// @description  Ulubione miejsca + auto-select + edycja F8: Multikino, Spektrum, GCF, Muzeum II WŚ, IKM, Helios, Cinema One, Cinema City, Kino Nowe Horyzonty (refaktor core)
// @match        https://multikino.pl/*
// @match        https://www.multikino.pl/*
// @match        https://*.multikino.pl/*
// @match        https://bilety.kinospektrum.pl/*
// @match        https://bilet.gcf.org.pl/*
// @match        https://bilety.muzeum1939.pl/*
// @match        https://bilety.ikm.gda.pl/*
// @match        https://bilety.helios.pl/*
// @match        https://bilety.cinemaone.pl/*
// @match        https://tickets.cinema-city.pl/*
// @match        https://www.kinonh.pl/*
// @match        https://*.kinonh.pl/*
// @match        https://kinonh.pl/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @run-at       document-idle
// ==/UserScript==

(function () {
'use strict';
const SCRIPT_VERSION =
    '10.2';


const host =
    location.hostname.toLowerCase();


const UNIVERSAL_CALIBRATION_PREFIX =
    'cinemaSeats.calibration.v1';


// ============================================================
// WSPÓLNY CORE
// ============================================================

function delay(ms) {

    return new Promise(
        resolve => setTimeout(resolve, ms)
    );
}


function compactText(text) {

    return (text || '')
        .replace(/\s+/g, ' ')
        .trim();
}


function lowerText(text) {

    return compactText(text)
        .toLowerCase();
}


function getPageWindow() {

    try {

        return (
            typeof unsafeWindow !== 'undefined'
                ? unsafeWindow
                : window
        );
    }

    catch (_) {

        return window;
    }
}


function dispatchPageClick(
    element,
    coordinates = null
) {

    if (!element) {
        return false;
    }


    const rect =
        element.getBoundingClientRect();


    const page =
        getPageWindow();


    const MouseEventCtor =
        page.MouseEvent || MouseEvent;


    const clientX =
        coordinates?.x
        ??
        (rect.left + rect.width / 2);


    const clientY =
        coordinates?.y
        ??
        (rect.top + rect.height / 2);


    const options = {
        bubbles: true,
        cancelable: true,
        view: page,
        clientX,
        clientY
    };


    for (
        const type
        of [
            'mousedown',
            'mouseup',
            'click'
        ]
    ) {

        element.dispatchEvent(
            new MouseEventCtor(
                type,
                options
            )
        );
    }


    return true;
}


function outlineTheme(
    primary
) {

    return {
        border:
            primary
                ? '3px solid #ff9500'
                : '3px dashed #00a8ff',
        boxShadow:
            primary
                ? (
                    '0 0 0 1px white,' +
                    '0 0 6px rgba(255,149,0,.65)'
                )
                : (
                    '0 0 0 1px white,' +
                    '0 0 6px rgba(0,168,255,.65)'
                )
    };
}


// ============================================================
// EKSPORT / IMPORT USTAWIEŃ WSZYSTKICH KIN
// ============================================================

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

function installSettingsBackup() {
    const backup = createSettingsBackup({
        list: () => GM_listValues(),
        get: key => GM_getValue(key),
        set: (key, value) => GM_setValue(key, value),
        remove: key => GM_deleteValue(key)
    });
    let importing = false;
    const reportError = error => {
        console.error('[Cinema Seats] Kopia ustawień:', error);
        alert('Cinema Favourite Seats\n' + error.message);
    };

    GM_registerMenuCommand('Eksportuj ustawienia — wszystkie kina', () => {
        let url;
        let link;
        try {
            const text = backup.exportText();
            if (!JSON.parse(text).settings.length) {
                alert('Brak zapisanych ustawień. Ustaw miejsca za pomocą F8. '
                    + 'Wbudowane kina, sale i domyślne miejsca są częścią skryptu.');
                return;
            }
            url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
            link = document.createElement('a');
            link.href = url;
            link.download = 'cinema-favourite-seats-settings-'
                + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
            link.hidden = true;
            document.body.appendChild(link);
            link.click();
        } catch (error) { reportError(error); }
        finally {
            link?.remove();
            if (url) setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
    });

    GM_registerMenuCommand('Importuj ustawienia z pliku…', () => {
        if (importing) return;
        importing = true;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.hidden = true;
        const cleanup = () => { input.remove(); importing = false; };
        input.addEventListener('cancel', cleanup, { once: true });
        input.addEventListener('change', async () => {
            try {
                const file = input.files?.[0];
                if (!file) return;
                if (file.size > backup.maxBytes) throw new Error('Maksymalny rozmiar pliku to 5 MB.');
                const result = backup.importText(await file.text(), ({ count, overwritten }) =>
                    confirm('Zaimportować ustawienia Cinema Favourite Seats?\n\n'
                        + 'Liczba wpisów: ' + count + '\n'
                        + 'Istniejące wpisy do nadpisania: ' + overwritten + '\n\n'
                        + 'Pozostałe ustawienia zostaną zachowane. '
                        + 'Aby zachować kopię wcześniejszych ustawień, najpierw wyeksportuj obecną konfigurację.'));
                if (result.cancelled) return;
                alert(result.count
                    ? 'Zaimportowano wpisów: ' + result.count + '. Odśwież otwarte strony kin, '
                        + 'aby wczytać ustawienia. Odświeżenie może zmienić bieżący wybór miejsc.'
                    : 'Plik nie zawiera zapisanych ustawień. Niczego nie zmieniono.');
            } catch (error) { reportError(error); }
            finally { cleanup(); }
        }, { once: true });
        try {
            document.body.appendChild(input);
            input.click();
        } catch (error) { cleanup(); reportError(error); }
    });
}

// ============================================================
// ROUTER
// ============================================================

installSettingsBackup();

const ROUTES = [
    [
        () => (
            host === 'kinonh.pl'
            || host.endsWith('.kinonh.pl')
        ),
        initKNH
    ],
    [
        () => host === 'tickets.cinema-city.pl',
        initCinemaCity
    ],
    [
        () => host === 'bilety.cinemaone.pl',
        initCinemaOne
    ],
    [
        () => host === 'bilety.helios.pl',
        initHelios
    ],
    [
        () => host === 'bilety.ikm.gda.pl',
        initIKM
    ],
    [
        () => host === 'bilety.muzeum1939.pl',
        initMuseum1939
    ],
    [
        () => host === 'bilet.gcf.org.pl',
        initGCF
    ],
    [
        () => host === 'bilety.kinospektrum.pl',
        initSpektrum
    ],
    [
        () => (
            host === 'multikino.pl'
            || host.endsWith('.multikino.pl')
        ),
        initMultikino
    ]
];


for (
    const [matches, init]
    of ROUTES
) {

    if (!matches()) {
        continue;
    }


    init();

    return;
}


// ============================================================
// WSPÓLNE API
// ============================================================

function exposeApi(
    api
) {

    try {

        if (
            typeof unsafeWindow !==
            'undefined'
        ) {

            unsafeWindow.CinemaSeats =
                api;

        }

        else {

            window.CinemaSeats =
                api;
        }

    }

    catch (
        error
    ) {

        console.warn(
            '[Cinema Seats] API:',
            error
        );
    }
}


// ============================================================
// WSPÓLNA KALIBRACJA F8 — POZA MULTIKINEM
//
// F8       -> rozpocznij / anuluj kalibrację
// 1. klik  -> ulubione miejsce
// 2. klik  -> miejsce alternatywne i zapis
// Enter    -> po 1. kliku zapisz tylko ulubione
// Esc      -> anuluj
// Shift+F8 -> przywróć ustawienia wbudowane dla bieżącej sali
// ============================================================

function calibrationKeyPart(
    value
) {

    return String(
        value ?? ''
    )
        .trim()
        .toLowerCase()
        .replace(
            /[^a-z0-9ąćęłńóśźż_-]+/gi,
            '-'
        )
        .replace(
            /^-+|-+$/g,
            ''
        )
        ||
        'default';
}


function calibrationStorageKey(
    siteKey,
    room
) {

    return (
        `${UNIVERSAL_CALIBRATION_PREFIX}.` +
        `${calibrationKeyPart(siteKey)}.` +
        `room.${calibrationKeyPart(room)}`
    );
}


function readSeatPreferenceOverride(
    siteKey,
    room
) {

    try {

        const raw =
            GM_getValue(
                calibrationStorageKey(
                    siteKey,
                    room
                ),
                null
            );


        if (!raw) {
            return null;
        }


        const parsed =
            typeof raw === 'string'
                ? JSON.parse(raw)
                : raw;


        if (
            !Array.isArray(parsed)
            ||
            !parsed.length
        ) {
            return null;
        }


        return parsed
            .filter(
                preference =>
                    preference
                    &&
                    typeof preference === 'object'
            )
            .map(
                preference => ({
                    ...preference
                })
            );
    }

    catch (error) {

        console.warn(
            '[Cinema Seats][F8] Błąd odczytu kalibracji:',
            error
        );


        return null;
    }
}


function resolveSeatPreferences(
    siteKey,
    room,
    defaults
) {

    return (
        readSeatPreferenceOverride(
            siteKey,
            room
        )
        ||
        defaults
        ||
        null
    );
}


function saveSeatPreferenceOverride(
    siteKey,
    room,
    preferences
) {

    if (
        !Array.isArray(preferences)
        ||
        !preferences.length
    ) {

        throw new Error(
            'Brak miejsc do zapisania.'
        );
    }


    GM_setValue(
        calibrationStorageKey(
            siteKey,
            room
        ),
        JSON.stringify(
            preferences
        )
    );
}


function clearSeatPreferenceOverride(
    siteKey,
    room
) {

    GM_deleteValue(
        calibrationStorageKey(
            siteKey,
            room
        )
    );
}


function installUniversalSeatCalibration(
    options
) {

    const state = {
        active: false,
        room: null,
        siteKey: null,
        primary: null,
        step: 0
    };


    const TOAST_ID =
        'cfs-universal-calibration-toast';


    function describe(
        preference
    ) {

        try {

            const result =
                options.describePreference
                    ?.(
                        preference
                    );


            if (result) {
                return result;
            }
        }

        catch (_) {
            // fallback niżej
        }


        if (
            preference?.row !== undefined
            &&
            preference?.seat !== undefined
        ) {

            return (
                `R${preference.row}` +
                `/M${preference.seat}`
            );
        }


        if (
            preference?.dataTest
        ) {

            return preference.dataTest;
        }


        return 'wybrane miejsce';
    }


    function toast(
        message,
        timeout = 5000
    ) {

        let element =
            document.getElementById(
                TOAST_ID
            );


        if (!element) {

            element =
                document.createElement(
                    'div'
                );


            element.id =
                TOAST_ID;


            Object.assign(
                element.style,
                {
                    position: 'fixed',
                    left: '50%',
                    bottom: '28px',
                    transform: 'translateX(-50%)',
                    maxWidth: 'min(760px, calc(100vw - 32px))',
                    padding: '12px 18px',
                    borderRadius: '8px',
                    background: 'rgba(20,20,20,.94)',
                    color: '#fff',
                    border: '2px solid #ff9500',
                    boxShadow: '0 4px 18px rgba(0,0,0,.35)',
                    font: '600 15px/1.35 system-ui, sans-serif',
                    textAlign: 'center',
                    pointerEvents: 'none',
                    zIndex: '2147483647'
                }
            );


            document.body.appendChild(
                element
            );
        }


        element.textContent =
            message;


        element.style.display =
            'block';


        clearTimeout(
            toast.timer
        );


        if (timeout > 0) {

            toast.timer =
                setTimeout(
                    () => {

                        element.style.display =
                            'none';
                    },
                    timeout
                );
        }
    }


    function currentContext() {

        const room =
            options.detectRoom
                ?.();


        const siteKey =
            options.getSiteKey
                ?.();


        if (
            room === null
            ||
            room === undefined
            ||
            room === ''
            ||
            !siteKey
        ) {

            return null;
        }


        return {
            room:
                String(room),
            siteKey:
                String(siteKey)
        };
    }


    function stop(
        cancelled = false
    ) {

        state.active =
            false;


        state.room =
            null;


        state.siteKey =
            null;


        state.primary =
            null;


        state.step =
            0;


        if (cancelled) {

            toast(
                'Kalibracja anulowana.',
                1800
            );
        }
    }


    function commit(
        preferences
    ) {

        saveSeatPreferenceOverride(
            state.siteKey,
            state.room,
            preferences
        );


        const label =
            preferences
                .map(describe)
                .join(' → ');


        const room =
            state.room;


        stop(false);


        toast(
            `✓ Sala ${room}: zapisano ${label}`,
            3500
        );


        try {

            options.onChanged
                ?.();
        }

        catch (error) {

            console.warn(
                '[Cinema Seats][F8] onChanged:',
                error
            );
        }
    }


    function start() {

        const context =
            currentContext();


        if (!context) {

            toast(
                'Nie udało się wykryć kina lub sali.',
                2500
            );


            return;
        }


        state.active =
            true;


        state.room =
            context.room;


        state.siteKey =
            context.siteKey;


        state.primary =
            null;


        state.step =
            1;


        toast(
            `Sala ${state.room}: kliknij ULUBIONE miejsce. ` +
            'Esc = anuluj.',
            0
        );
    }


    document.addEventListener(
        'keydown',
        event => {

            if (
                event.key === 'F8'
                &&
                event.shiftKey
            ) {

                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();


                const context =
                    currentContext();


                if (!context) {

                    toast(
                        'Nie udało się wykryć kina lub sali.'
                    );


                    return;
                }


                clearSeatPreferenceOverride(
                    context.siteKey,
                    context.room
                );


                stop(false);


                toast(
                    `✓ Sala ${context.room}: przywrócono ustawienia wbudowane.`,
                    3000
                );


                try {

                    options.onChanged
                        ?.();
                }

                catch (_) {
                    // ignore
                }


                return;
            }


            if (
                event.key === 'F8'
            ) {

                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();


                if (state.active) {

                    stop(true);

                }

                else {

                    start();
                }


                return;
            }


            if (
                event.key === 'Escape'
                &&
                state.active
            ) {

                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();


                stop(true);


                return;
            }


            if (
                event.key === 'Enter'
                &&
                state.active
                &&
                state.step === 2
                &&
                state.primary
            ) {

                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();


                commit([
                    state.primary
                ]);
            }
        },
        true
    );


    document.addEventListener(
        'click',
        event => {

            if (
                !state.active
                ||
                !event.isTrusted
            ) {

                return;
            }


            let preference =
                null;


            try {

                preference =
                    options.pickPreference
                        ?.(
                            event
                        )
                    ||
                    null;
            }

            catch (error) {

                console.warn(
                    '[Cinema Seats][F8] Nie udało się odczytać miejsca:',
                    error
                );


                return;
            }


            if (!preference) {
                return;
            }


            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();


            if (
                state.step === 1
            ) {

                state.primary = {
                    ...preference
                };


                state.step =
                    2;


                toast(
                    `✓ Ulubione: ${describe(state.primary)}. ` +
                    'Kliknij ALTERNATYWNE miejsce albo naciśnij Enter, ' +
                    'aby zapisać bez alternatywy.',
                    0
                );


                return;
            }


            if (
                state.step === 2
            ) {

                const alternate = {
                    ...preference
                };


                const primaryJson =
                    JSON.stringify(
                        state.primary
                    );


                const alternateJson =
                    JSON.stringify(
                        alternate
                    );


                if (
                    primaryJson ===
                    alternateJson
                ) {

                    commit([
                        state.primary
                    ]);


                    return;
                }


                commit([
                    state.primary,
                    alternate
                ]);
            }
        },
        true
    );


    return {
        isActive:
            () => state.active,
        start,
        cancel:
            () => stop(true),
        resetCurrent() {

            const context =
                currentContext();


            if (!context) {
                return false;
            }


            clearSeatPreferenceOverride(
                context.siteKey,
                context.room
            );


            options.onChanged
                ?.();


            return true;
        },
        currentOverride() {

            const context =
                currentContext();


            if (!context) {
                return null;
            }


            return readSeatPreferenceOverride(
                context.siteKey,
                context.room
            );
        }
    };
}


// ============================================================
// ============================================================
//
// KINO NOWE HORYZONTY — WROCŁAW
//
// Sala 1: XII18
// Sala 2: VI1
// Sala 3: VI1
// Sala 4: VI1
// Sala 5: VI1
// Sala 6: VI1
// Sala 7: IX12
//
// KNH udostępnia numer rzędu i miejsca bezpośrednio na fotelu:
//   .seat[rzad="12"][miejsce="18"]
//
// Stany:
//   seat free   = dostępne
//   seat taken  = niedostępne
//   seat chosen = wybrane
//
// Wybór jest dwuetapowy:
//   fotel -> "bilet normalny" -> seat chosen
//
// ============================================================
// ============================================================

function initKNH() {

    const CONFIG = {

        '1': [
            { row: 12, seat: 18 }
        ],

        '2': [
            { row: 6, seat: 1 }
        ],

        '3': [
            { row: 6, seat: 1 }
        ],

        '4': [
            { row: 6, seat: 1 }
        ],

        '5': [
            { row: 6, seat: 1 }
        ],

        '6': [
            { row: 6, seat: 1 }
        ],

        '7': [
            { row: 9, seat: 12 }
        ]
    };


    function getRoomPreferences(
        room
    ) {

        return resolveSeatPreferences(
            'knh',
            room,
            CONFIG[room] || null
        );
    }


    const BOX_PREFIX =
        'cfs-knh-outline-';

    const INITIAL_SETTLE_MS = 0;
    const READY_RETRY_MS = 250;
    const READY_MAX_ATTEMPTS = 120;
    const TICKET_TIMEOUT_MS = 4500;
    const SELECT_TIMEOUT_MS = 4500;


    let outlineController = null;
    let mutationObserver = null;
    let runTimer = null;
    let running = false;

    // Auto-select ma działać tylko raz dla danego seansu/sali.
    // Po automatycznym wyborze użytkownik może ręcznie odznaczyć
    // ulubione miejsce albo wybrać inne — observer nie wymusi go ponownie.
    let autoSelectionContextKey = null;
    let autoSelectionDone = false;


    function log(...args) {

        console.log(
            '[Cinema Seats / KNH]',
            ...args
        );
    }




    const normalize = lowerText;


    const pageWindow = getPageWindow;


    // ========================================================
    // SALA
    // ========================================================

    function detectRoom() {

        const text =
            (document.body?.innerText || '')
                .replace(/\s+/g, ' ');


        const matches = [
            ...text.matchAll(
                /\bsala\s*:?\s*([1-7])\b/gi
            )
        ];


        const found =
            matches
                .map(match => match[1])
                .find(room => CONFIG[room]);


        if (found) {
            return found;
        }


        // Dodatkowe zabezpieczenie dla sal z unikalną
        // preferencją. Przydaje się, gdy nagłówek seansu
        // zostanie wstawiony chwilę później niż plan.
        if (
            document.querySelector(
                '.seat[rzad="12"][miejsce="18"]'
            )
        ) {
            return '1';
        }


        if (
            document.querySelector(
                '.seat[rzad="9"][miejsce="12"]'
            )
            &&
            !document.querySelector(
                '.seat[rzad="12"][miejsce="18"]'
            )
        ) {
            return '7';
        }


        return null;
    }


    // ========================================================
    // FOTEL
    // ========================================================

    function findSeat(row, seat) {

        return document.querySelector(
            `.seat[rzad="${Number(row)}"][miejsce="${Number(seat)}"]`
        );
    }


    function isSelected(row, seat) {

        return Boolean(
            findSeat(row, seat)
                ?.classList
                .contains('chosen')
        );
    }


    function isUnavailable(row, seat) {

        const element =
            findSeat(row, seat);


        return (
            !element
            ||
            element.classList.contains('taken')
        );
    }


    function isAvailable(row, seat) {

        const element =
            findSeat(row, seat);


        return Boolean(
            element
            &&
            !element.classList.contains('taken')
            &&
            (
                element.classList.contains('free')
                ||
                element.classList.contains('chosen')
            )
        );
    }


    // ========================================================
    // CLICK
    // ========================================================

    function dispatchClick(element, x = null, y = null) {

        if (!element) {
            return false;
        }


        const rect =
            element.getBoundingClientRect();


        if (
            rect.width <= 0
            ||
            rect.height <= 0
        ) {
            return false;
        }


        return dispatchPageClick(
            element,
            { x, y }
        );
    }


    function clickSeat(row, seat) {

        return dispatchClick(
            findSeat(row, seat)
        );
    }


    // ========================================================
    // "BILET NORMALNY"
    // ========================================================

    function findNormalTicket() {

        const walker =
            document.createTreeWalker(
                document.body,
                NodeFilter.SHOW_TEXT
            );


        let node;


        while (
            (node = walker.nextNode())
        ) {

            if (
                normalize(node.nodeValue) !==
                'bilet normalny'
            ) {
                continue;
            }


            const range =
                document.createRange();


            range.selectNodeContents(node);


            const rect =
                range.getBoundingClientRect();


            if (
                rect.width <= 0
                ||
                rect.height <= 0
            ) {
                continue;
            }


            const parent =
                node.parentElement;


            let clickable =
                parent?.closest(
                    'button, a, [role="button"], [onclick]'
                );


            if (!clickable) {

                const hit =
                    document.elementFromPoint(
                        rect.left +
                        rect.width / 2,

                        rect.top +
                        rect.height / 2
                    );


                clickable =
                    hit?.closest(
                        'button, a, [role="button"], [onclick]'
                    )
                    ||
                    hit;
            }


            clickable ||= parent;


            if (!clickable) {
                continue;
            }


            return {
                clickable,
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2
            };
        }


        return null;
    }


    async function waitForNormalTicket(timeout = TICKET_TIMEOUT_MS) {

        const started =
            performance.now();


        while (
            performance.now() - started < timeout
        ) {

            const option =
                findNormalTicket();


            if (option) {
                return option;
            }


            await delay(50);
        }


        return null;
    }


    async function waitForSelected(preference, timeout = SELECT_TIMEOUT_MS) {

        const started =
            performance.now();


        while (
            performance.now() - started < timeout
        ) {

            if (
                isSelected(
                    preference.row,
                    preference.seat
                )
            ) {
                return true;
            }


            await delay(50);
        }


        return false;
    }


    function clickNormalTicket(option) {

        if (!option?.clickable) {
            return false;
        }


        // KNH używa zwykłego DIV-a z inline onclick="ct($(this))".
        // Native .click() najpewniej wykonuje ten handler w kontekście
        // strony. Jeżeli strona kiedyś zmieni markup, zostaje fallback.
        try {

            if (
                typeof option.clickable.click ===
                'function'
            ) {

                option.clickable.click();

                return true;
            }
        }

        catch (error) {

            log(
                'Native click biletu nie zadziałał:',
                error
            );
        }


        return dispatchClick(
            option.clickable,
            option.x,
            option.y
        );
    }


    // ========================================================
    // RAMKA
    // ========================================================

    function clearOutlines() {

        document
            .querySelectorAll(
                `[id^="${BOX_PREFIX}"]`
            )
            .forEach(
                element =>
                    element.remove()
            );


        outlineController
            ?.abort();


        outlineController =
            null;
    }


    function drawOutline(preference, index = 0) {

        const element =
            findSeat(
                preference.row,
                preference.seat
            );


        if (!element) {
            return;
        }


        const id =
            BOX_PREFIX + index;


        document
            .getElementById(id)
            ?.remove();


        const box =
            document.createElement('div');


        box.id = id;


        const primary =
            index === 0;


        Object.assign(
            box.style,
            {
                position: 'absolute',
                boxSizing: 'border-box',
                ...outlineTheme(primary),
                borderRadius: '4px',
                pointerEvents: 'none',
                zIndex:
                    String(
                        2147483647 - index
                    )
            }
        );


        document.body.appendChild(box);


        function reposition() {

            const fresh =
                findSeat(
                    preference.row,
                    preference.seat
                );


            if (!fresh) {

                box.style.display =
                    'none';

                return;
            }


            const rect =
                fresh.getBoundingClientRect();


            if (
                rect.width <= 0
                ||
                rect.height <= 0
            ) {

                box.style.display =
                    'none';

                return;
            }


            box.style.display =
                'block';


            const PADDING = 3;


            box.style.left =
                `${
                    rect.left +
                    window.scrollX -
                    PADDING
                }px`;


            box.style.top =
                `${
                    rect.top +
                    window.scrollY -
                    PADDING
                }px`;


            box.style.width =
                `${
                    rect.width +
                    PADDING * 2
                }px`;


            box.style.height =
                `${
                    rect.height +
                    PADDING * 2
                }px`;
        }


        reposition();


        if (!outlineController) {

            outlineController =
                new AbortController();
        }


        window.addEventListener(
            'scroll',
            reposition,
            {
                passive: true,
                capture: true,
                signal:
                    outlineController.signal
            }
        );


        window.addEventListener(
            'resize',
            reposition,
            {
                passive: true,
                signal:
                    outlineController.signal
            }
        );
    }


    function drawPreferences(preferences) {

        clearOutlines();


        preferences.forEach(
            (preference, index) =>
                drawOutline(
                    preference,
                    index
                )
        );
    }


    // ========================================================
    // WYBÓR
    // ========================================================

    async function choosePreference(preference) {

        if (
            isSelected(
                preference.row,
                preference.seat
            )
        ) {
            return true;
        }


        if (
            !isAvailable(
                preference.row,
                preference.seat
            )
        ) {
            return false;
        }


        if (
            !clickSeat(
                preference.row,
                preference.seat
            )
        ) {
            return false;
        }


        const normalTicket =
            await waitForNormalTicket();


        if (!normalTicket) {

            log(
                `Nie pojawił się "bilet normalny" dla ` +
                `R${preference.row}/M${preference.seat}.`
            );

            return false;
        }


        if (
            !clickNormalTicket(
                normalTicket
            )
        ) {

            log(
                'Nie udało się kliknąć "bilet normalny".'
            );

            return false;
        }


        return await waitForSelected(
            preference
        );
    }


    // ========================================================
    // READY / RUN
    // ========================================================

    function buildAutoSelectionContextKey(room) {

        const params =
            new URLSearchParams(
                location.search
            );


        const eventId =
            params.get('eventId')
            ||
            params.get('eventid')
            ||
            location.pathname;


        return (
            `${eventId}|room:${room}`
        );
    }


    function syncAutoSelectionContext(room) {

        const key =
            buildAutoSelectionContextKey(
                room
            );


        if (
            key !==
            autoSelectionContextKey
        ) {

            autoSelectionContextKey =
                key;


            autoSelectionDone =
                false;


            log(
                'Nowy kontekst auto-select:',
                key
            );
        }


        return key;
    }


    function currentContext() {

        const room =
            detectRoom();


        const preferences =
            room
                ? getRoomPreferences(room)
                : null;


        const hasTargetSeat =
            Boolean(
                preferences
                ?.some(
                    preference =>
                        findSeat(
                            preference.row,
                            preference.seat
                        )
                )
            );


        return {
            room,
            preferences,
            hasTargetSeat
        };
    }


    async function waitForReady() {

        for (
            let attempt = 0;
            attempt < READY_MAX_ATTEMPTS;
            attempt++
        ) {

            const context =
                currentContext();


            if (
                context.room
                &&
                context.preferences
                &&
                context.hasTargetSeat
            ) {
                return context;
            }


            await delay(
                READY_RETRY_MS
            );
        }


        return currentContext();
    }


    async function run() {

        if (running) {
            return false;
        }


        running = true;


        try {

            const context =
                await waitForReady();


            if (
                !context.room
                ||
                !context.preferences
                ||
                !context.hasTargetSeat
            ) {

                log(
                    'Plan jeszcze niegotowy albo nie wykryto sali.',
                    context
                );

                return false;
            }


            const {
                room,
                preferences
            } = context;


            syncAutoSelectionContext(
                room
            );


            log(
                `Sala ${room}:`,
                preferences
            );


            // Ramka pozostaje informacją o preferencji niezależnie
            // od tego, czy użytkownik później odznaczy fotel.
            drawPreferences(
                preferences
            );


            let selectedPreference =
                preferences.find(
                    preference =>
                        isSelected(
                            preference.row,
                            preference.seat
                        )
                )
                ||
                null;


            if (selectedPreference) {

                // Jeżeli miejsce było już zaznaczone przy pierwszym
                // wejściu albo właśnie zaznaczył je nasz auto-select,
                // uznajemy automatyczny wybór za zakończony.
                autoSelectionDone =
                    true;


                log(
                    `Preferowane miejsce było już wybrane: ` +
                    `R${selectedPreference.row}/M${selectedPreference.seat}.`
                );

                return true;
            }


            // Kluczowa zasada: po pierwszym skutecznym auto-select
            // nie wymuszamy ulubionego miejsca ponownie.
            // Dzięki temu użytkownik może je ręcznie odznaczyć
            // i wybrać dowolne inne miejsce.
            if (autoSelectionDone) {

                log(
                    'Auto-select dla tego seansu został już wykonany; ' +
                    'pozostawiam ręczny wybór użytkownika.'
                );

                return true;
            }


            await delay(
                INITIAL_SETTLE_MS
            );


            let hadSelectablePreference =
                false;


            for (
                const preference
                of preferences
            ) {

                if (
                    isUnavailable(
                        preference.row,
                        preference.seat
                    )
                ) {

                    log(
                        `R${preference.row}/M${preference.seat} ` +
                        'niedostępne — pomijam.'
                    );

                    continue;
                }


                hadSelectablePreference =
                    true;


                log(
                    `Wybieram ` +
                    `R${preference.row}/M${preference.seat}...`
                );


                const success =
                    await choosePreference(
                        preference
                    );


                if (success) {

                    selectedPreference =
                        preference;


                    // Od tej chwili observer może jedynie odświeżać
                    // ramkę. Nigdy nie zaznacza ponownie miejsca,
                    // które użytkownik później ręcznie odznaczy.
                    autoSelectionDone =
                        true;


                    log(
                        `Wybrano ` +
                        `R${preference.row}/M${preference.seat} ` +
                        '+ bilet normalny.'
                    );


                    await new Promise(
                        requestAnimationFrame
                    );


                    drawPreferences(
                        preferences
                    );


                    return true;
                }
            }


            // Jeżeli wszystkie preferowane miejsca były jednoznacznie
            // niedostępne, nie próbujemy ich ponownie po każdej zmianie DOM.
            if (!hadSelectablePreference) {
                autoSelectionDone = true;
            }


            drawPreferences(
                preferences
            );


            return false;
        }

        catch (error) {

            console.error(
                '[Cinema Seats / KNH] Błąd:',
                error
            );

            return false;
        }

        finally {

            running = false;
        }
    }


    function scheduleRun(ms = 120) {

        clearTimeout(
            runTimer
        );


        runTimer =
            setTimeout(
                () => {
                    run();
                },
                ms
            );
    }


    const calibration =
        installUniversalSeatCalibration({

            getSiteKey:
                () => 'knh',

            detectRoom,

            pickPreference(
                event
            ) {

                const target =
                    event.target;


                if (
                    !(target instanceof Element)
                ) {
                    return null;
                }


                const seat =
                    target.closest(
                        '.seat[rzad][miejsce]'
                    );


                if (!seat) {
                    return null;
                }


                const row =
                    Number(
                        seat.getAttribute(
                            'rzad'
                        )
                    );


                const seatNumber =
                    Number(
                        seat.getAttribute(
                            'miejsce'
                        )
                    );


                if (
                    !Number.isFinite(row)
                    ||
                    !Number.isFinite(seatNumber)
                ) {
                    return null;
                }


                return {
                    row,
                    seat:
                        seatNumber
                };
            },

            describePreference:
                preference =>
                    `R${preference.row}/M${preference.seat}`,

            onChanged() {

                // Kalibracja nie ma natychmiast wymuszać nowego
                // miejsca na bieżącym seansie. Aktualizujemy tylko
                // obwódki; nowy auto-select zadziała przy następnym
                // kontekście/seansie.
                autoSelectionDone =
                    true;


                scheduleRun(
                    0
                );
            }

        });


    // KNH doładowuje i podmienia fragmenty strony AJAX-em.
    // Jednorazowe run() potrafi więc wykonać się zanim plan
    // siedzeń faktycznie trafi do DOM. Obserwator uruchamia
    // adapter ponownie, gdy pojawiają się/zmieniają fotele.
    mutationObserver =
        new MutationObserver(
            mutations => {

                const relevant =
                    mutations.some(
                        mutation => {

                            if (
                                mutation.type === 'attributes'
                                &&
                                mutation.target instanceof Element
                                &&
                                mutation.target.classList?.contains('seat')
                            ) {
                                return true;
                            }


                            return [
                                ...mutation.addedNodes
                            ].some(
                                node =>
                                    node instanceof Element
                                    &&
                                    (
                                        node.matches?.('.seat, .ticketsPozycja')
                                        ||
                                        node.querySelector?.('.seat, .ticketsPozycja')
                                    )
                            );
                        }
                    );


                if (relevant) {
                    scheduleRun(100);
                }
            }
        );


    mutationObserver.observe(
        document.documentElement,
        {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: [
                'class'
            ]
        }
    );


    exposeApi({
        site: 'knh',
        detectRoom,
        config: CONFIG,
        findSeat,
        isSelected,
        isUnavailable,
        run,
        autoSelectStatus: () => ({
            context: autoSelectionContextKey,
            done: autoSelectionDone
        }),
        resetAutoSelect: () => {
            autoSelectionDone = false;
            scheduleRun(0);
        },
        rehighlight: () => {

            const context =
                currentContext();


            if (
                context.room
                &&
                context.preferences
            ) {

                drawPreferences(
                    context.preferences
                );
            }
        }
    });


    log(
        'Adapter uruchomiony:',
        location.href
    );


    scheduleRun(0);
}




// ============================================================
// ============================================================
//
// CINEMA CITY — STAROGARD GDAŃSKI + WROCŁAW KORONA
//
// Cinema City Starogard (x-cinema: 1095):
// Sala 1: IX11 -> VIII11
// Sala 2: VI1
// Sala 3: VI1
// Sala 4: VI1
// Sala 5: IX9
// Sala 6: VI1
//
// Cinema City Korona, Wrocław:
// Sala 7: IX11
// pozostałe sale: VI1
//
// Potwierdzony mechanizm:
// - plan siedzeń: #svg-seatmap,
// - pojedynczy fotel: mały <g> zawierający numer miejsca,
// - rzędy rekonstruowane przez grupowanie foteli po osi Y,
// - niedostępność: aria-description "miejsca niedostępne",
//   tabindex="-1" lub klasa "ua" na <use>,
// - klik: rect.seat-hit-area, sekwencja
//   mousedown -> mouseup -> click,
// - wybór potwierdzany przez .row-selection:
//   "rząd:X miejsce:Y",
// - ramki HTML są dopasowywane bezpośrednio do <rect>
//   fotela, więc skala pozostaje poprawna przy zoomie/resize.
//
// ============================================================
// ============================================================

function initCinemaCity() {

    const DEBUG = true;
    const AUTO_SELECT = true;

    const STAROGARD_CINEMA_ID =
        '1095';

    const MAP_ROW_TOLERANCE = 10;
    const INITIAL_SELECT_DELAY_MS = 650;
    const SELECT_CONFIRM_TIMEOUT_MS = 1400;
    const SELECT_RETRY_DELAY_MS = 300;
    const MAX_SELECT_ATTEMPTS = 4;

    const BOX_PREFIX =
        'cfs-cinemacity-outline-';

    const STAROGARD_CONFIG = {

        '1': [
            { row: 9, seat: 11 },
            { row: 8, seat: 11 }
        ],

        '2': [
            { row: 6, seat: 1 }
        ],

        '3': [
            { row: 6, seat: 1 }
        ],

        '4': [
            { row: 6, seat: 1 }
        ],

        '5': [
            { row: 9, seat: 9 }
        ],

        '6': [
            { row: 6, seat: 1 }
        ]
    };


    function getKoronaPreferences(
        room
    ) {

        if (!room) {
            return null;
        }

        if (
            String(room) === '7'
        ) {

            return [
                { row: 9, seat: 11 }
            ];
        }

        return [
            { row: 6, seat: 1 }
        ];
    }


    const state = {
        context: null,
        running: false,
        selectionFinished: false,
        selectedKey: null,
        outlineController: null
    };


    // ========================================================
    // HELPERS
    // ========================================================

    const normalize = lowerText;




    function log(
        ...args
    ) {

        if (!DEBUG) {
            return;
        }

        const profile =
            detectCinemaProfile();

        console.log(
            `[Cinema Seats][${profile?.name || 'Cinema City'}]`,
            ...args
        );
    }


    function seatKey(
        row,
        seat
    ) {

        return (
            `${Number(row)}/${Number(seat)}`
        );
    }


    // ========================================================
    // KONTEKST KINA / SALI
    // ========================================================

    function getCinemaId() {

        try {

            return (
                new URLSearchParams(
                    location.search
                )
                    .get(
                        'x-cinema'
                    )
                ||
                ''
            );
        }

        catch (
            error
        ) {

            return '';
        }
    }


    function detectCinemaProfile() {

        const cinemaId =
            getCinemaId();

        if (
            cinemaId ===
            STAROGARD_CINEMA_ID
        ) {

            return {
                id: 'starogard',
                name: 'Cinema City Starogard'
            };
        }

        const text =
            normalize(
                document.body
                    ?.innerText
            );

        if (
            text.includes(
                'cinema city starogard'
            )
        ) {

            return {
                id: 'starogard',
                name: 'Cinema City Starogard'
            };
        }

        if (
            text.includes(
                'cinema city korona'
            )
            ||
            text.includes(
                'wrocław korona'
            )
            ||
            text.includes(
                'wroclaw korona'
            )
            ||
            (
                text.includes('cinema city')
                &&
                text.includes('korona')
            )
        ) {

            return {
                id: 'korona',
                name: 'Cinema City Korona'
            };
        }

        return null;
    }


    function detectRoom() {

        const text =
            (
                document.body
                    ?.innerText
                ||
                ''
            )
                .replace(
                    /\s+/g,
                    ' '
                );

        const match =
            text.match(
                /\bSala\s*(\d+)\b/i
            );

        return (
            match
                ? match[1]
                : null
        );
    }


    function getContext() {

        const profile =
            detectCinemaProfile();

        if (!profile) {
            return null;
        }

        const room =
            detectRoom();

        if (!room) {
            return null;
        }

        let defaults =
            null;

        if (
            profile.id ===
            'starogard'
        ) {

            defaults =
                STAROGARD_CONFIG[room]
                ||
                null;
        }

        else if (
            profile.id ===
            'korona'
        ) {

            defaults =
                getKoronaPreferences(
                    room
                );
        }


        const preferences =
            resolveSeatPreferences(
                `cinemacity.${profile.id}`,
                room,
                defaults
            );


        if (!preferences) {
            return null;
        }

        return {
            cinemaId:
                getCinemaId(),
            cinema:
                profile.name,
            profile:
                profile.id,
            room,
            key:
                `${profile.id}|${getCinemaId()}|${room}|${location.pathname}`,
            preferences
        };
    }


    // ========================================================
    // WYBRANE MIEJSCA
    // ========================================================

    function getSelectedSeats() {

        const result = [];

        for (
            const element
            of document.querySelectorAll(
                '.row-selection'
            )
        ) {

            const text =
                normalize(
                    element.textContent
                );

            const match =
                text.match(
                    /rząd\s*:\s*(\d+)\s+miejsce\s*:\s*(\d+)/i
                );

            if (!match) {
                continue;
            }

            result.push({
                row:
                    Number(match[1]),
                seat:
                    Number(match[2]),
                element
            });
        }

        return result;
    }


    function isSelected(
        row,
        seat
    ) {

        const wanted =
            seatKey(
                row,
                seat
            );

        return (
            getSelectedSeats()
                .some(
                    record =>
                        seatKey(
                            record.row,
                            record.seat
                        ) ===
                        wanted
                )
        );
    }


    // ========================================================
    // MAPA SALI
    // ========================================================

    function getSeatMapSvg() {

        return document.querySelector(
            '#svg-seatmap'
        );
    }


    function buildSeatMap() {

        const svg =
            getSeatMapSvg();

        if (!svg) {
            return [];
        }

        const seats = [
            ...svg.querySelectorAll(
                'g'
            )
        ]
            .map(
                group => {

                    const rect =
                        group
                            .getBoundingClientRect();

                    const text =
                        (
                            group.textContent
                            ||
                            ''
                        )
                            .replace(
                                /\s+/g,
                                ' '
                            )
                            .trim();

                    return {
                        group,
                        number:
                            /^\d+$/.test(
                                text
                            )
                                ? Number(text)
                                : null,
                        x:
                            rect.left +
                            rect.width / 2,
                        y:
                            rect.top +
                            rect.height / 2,
                        width:
                            rect.width,
                        height:
                            rect.height
                    };
                }
            )
            .filter(
                record =>
                    record.number !== null
                    &&
                    record.width >= 30
                    &&
                    record.width <= 60
                    &&
                    record.height >= 30
                    &&
                    record.height <= 60
            );

        seats.sort(
            (a, b) =>
                a.y - b.y
        );

        const rows = [];

        for (
            const seat
            of seats
        ) {

            let row =
                rows.find(
                    candidate =>
                        Math.abs(
                            candidate.y -
                            seat.y
                        ) <=
                        MAP_ROW_TOLERANCE
                );

            if (!row) {

                row = {
                    y:
                        seat.y,
                    seats:
                        []
                };

                rows.push(
                    row
                );
            }

            row.seats.push(
                seat
            );

            row.y =
                row.seats.reduce(
                    (
                        sum,
                        item
                    ) =>
                        sum + item.y,
                    0
                )
                /
                row.seats.length;
        }

        rows.sort(
            (a, b) =>
                a.y - b.y
        );

        rows.forEach(
            (
                row,
                index
            ) => {

                row.row =
                    index + 1;

                row.seats.sort(
                    (a, b) =>
                        a.x - b.x
                );
            }
        );

        return rows;
    }


    function findSeat(
        rowNumber,
        seatNumber
    ) {

        const rows =
            buildSeatMap();

        const row =
            rows.find(
                item =>
                    item.row ===
                    Number(
                        rowNumber
                    )
            );

        if (!row) {
            return null;
        }

        const seat =
            row.seats.find(
                item =>
                    item.number ===
                    Number(
                        seatNumber
                    )
            );

        if (!seat) {
            return null;
        }

        return {
            ...seat,
            row:
                Number(rowNumber),
            seat:
                Number(seatNumber),
            g:
                seat.group
        };
    }


    // ========================================================
    // DOSTĘPNOŚĆ
    // ========================================================

    function getSeatUse(
        record
    ) {

        return (
            record
                ?.g
                ?.querySelector(
                    'use'
                )
            ||
            null
        );
    }


    function getSeatDescription(
        record
    ) {

        const use =
            getSeatUse(
                record
            );

        if (!use) {
            return '';
        }

        return normalize(
            use.getAttribute(
                'aria-description'
            )
        );
    }


    function isUnavailable(
        record
    ) {

        if (!record?.g) {
            return true;
        }

        const use =
            getSeatUse(
                record
            );

        if (!use) {
            return true;
        }

        const description =
            getSeatDescription(
                record
            );

        return (
            description.includes(
                'niedostępne'
            )
            ||
            use.getAttribute(
                'tabindex'
            ) === '-1'
            ||
            use.classList.contains(
                'ua'
            )
        );
    }


    function isAvailable(
        record
    ) {

        return (
            !!record?.g
            &&
            !isUnavailable(
                record
            )
        );
    }


    // ========================================================
    // KLIK
    // ========================================================

    function getSeatHitArea(
        record
    ) {

        return (
            record
                ?.g
                ?.querySelector(
                    'rect.seat-hit-area'
                )
            ||
            record
                ?.g
                ?.querySelector(
                    'rect'
                )
            ||
            null
        );
    }


    function dispatchSeatClick(
        record
    ) {

        return dispatchPageClick(
            getSeatHitArea(record)
        );
    }


    async function waitForSelected(
        preference,
        timeout =
            SELECT_CONFIRM_TIMEOUT_MS
    ) {

        const start =
            performance.now();

        while (
            performance.now() -
            start <
            timeout
        ) {

            if (
                isSelected(
                    preference.row,
                    preference.seat
                )
            ) {
                return true;
            }

            await delay(50);
        }

        return false;
    }


    async function tryPreference(
        preference
    ) {

        for (
            let attempt = 1;
            attempt <=
            MAX_SELECT_ATTEMPTS;
            attempt++
        ) {

            const record =
                findSeat(
                    preference.row,
                    preference.seat
                );

            if (!record) {

                log(
                    'Nie znaleziono:',
                    preference
                );

                return false;
            }

            if (
                isSelected(
                    preference.row,
                    preference.seat
                )
            ) {
                return true;
            }

            if (
                isUnavailable(
                    record
                )
            ) {

                log(
                    'Niedostępne:',
                    preference
                );

                return false;
            }

            log(
                `Klikam R${preference.row}/M${preference.seat}, próba ${attempt}.`
            );

            if (
                !dispatchSeatClick(
                    record
                )
            ) {
                return false;
            }

            if (
                await waitForSelected(
                    preference
                )
            ) {
                return true;
            }

            await delay(
                SELECT_RETRY_DELAY_MS
            );
        }

        return false;
    }


    // ========================================================
    // RAMKI
    // ========================================================

    function removeOutlines() {

        document
            .querySelectorAll(
                `[id^="${BOX_PREFIX}"]`
            )
            .forEach(
                element =>
                    element.remove()
            );

        state.outlineController
            ?.abort();

        state.outlineController =
            null;
    }


    function outlineStyle(
        index
    ) {

        return outlineTheme(
            index === 0
        );
    }


    function drawOutlines(
        preferences
    ) {

        removeOutlines();

        state.outlineController =
            new AbortController();

        const controller =
            state.outlineController;

        preferences.forEach(
            (
                preference,
                index
            ) => {

                const box =
                    document.createElement(
                        'div'
                    );

                box.id =
                    `${BOX_PREFIX}${index}`;

                const style =
                    outlineStyle(
                        index
                    );

                Object.assign(
                    box.style,
                    {
                        position:
                            'absolute',
                        boxSizing:
                            'border-box',
                        borderRadius:
                            '5px',
                        pointerEvents:
                            'none',
                        zIndex:
                            String(
                                2147483647 -
                                index
                            ),
                        ...style
                    }
                );

                document.body
                    .appendChild(
                        box
                    );

                function reposition() {

                    const record =
                        findSeat(
                            preference.row,
                            preference.seat
                        );

                    const hitArea =
                        getSeatHitArea(
                            record
                        );

                    if (!hitArea) {

                        box.style.display =
                            'none';

                        return;
                    }

                    const rect =
                        hitArea
                            .getBoundingClientRect();

                    if (
                        rect.width <= 0
                        ||
                        rect.height <= 0
                    ) {

                        box.style.display =
                            'none';

                        return;
                    }

                    box.style.display =
                        'block';

                    const padding = 3;

                    box.style.left =
                        `${rect.left + window.scrollX - padding}px`;

                    box.style.top =
                        `${rect.top + window.scrollY - padding}px`;

                    box.style.width =
                        `${rect.width + padding * 2}px`;

                    box.style.height =
                        `${rect.height + padding * 2}px`;
                }

                reposition();

                window.addEventListener(
                    'scroll',
                    reposition,
                    {
                        passive: true,
                        capture: true,
                        signal:
                            controller.signal
                    }
                );

                window.addEventListener(
                    'resize',
                    reposition,
                    {
                        passive: true,
                        signal:
                            controller.signal
                    }
                );
            }
        );
    }


    // ========================================================
    // UPDATE
    // ========================================================

    async function update() {

        if (state.running) {
            return;
        }

        if (!detectCinemaProfile()) {
            return;
        }

        const context =
            getContext();

        if (!context) {
            return;
        }

        const svg =
            getSeatMapSvg();

        if (!svg) {
            return;
        }

        if (
            state.context !==
            context.key
        ) {

            state.context =
                context.key;

            state.selectionFinished =
                false;

            state.selectedKey =
                null;

            removeOutlines();

            log(
                'Nowy kontekst:',
                context
            );
        }

        state.running = true;

        try {

            const preferences =
                context.preferences;

            const selectedSeats =
                getSelectedSeats();

            const alreadyPreferred =
                preferences.find(
                    preference =>
                        isSelected(
                            preference.row,
                            preference.seat
                        )
                );

            if (alreadyPreferred) {

                state.selectionFinished =
                    true;

                state.selectedKey =
                    seatKey(
                        alreadyPreferred.row,
                        alreadyPreferred.seat
                    );
            }

            else if (
                selectedSeats.length > 0
            ) {

                // Jeżeli użytkownik/session ma już wybrane
                // inne miejsce, nie dokładamy automatycznie
                // kolejnego biletu.
                state.selectionFinished =
                    true;

                state.selectedKey =
                    null;

                log(
                    'Istnieje już inne wybrane miejsce; auto-select pominięty.',
                    selectedSeats
                );
            }

            else if (
                AUTO_SELECT
                &&
                !state.selectionFinished
            ) {

                await delay(
                    INITIAL_SELECT_DELAY_MS
                );

                for (
                    const preference
                    of preferences
                ) {

                    const record =
                        findSeat(
                            preference.row,
                            preference.seat
                        );

                    if (!record) {
                        continue;
                    }

                    if (
                        isUnavailable(
                            record
                        )
                    ) {

                        log(
                            'Pomijam niedostępne:',
                            preference
                        );

                        continue;
                    }

                    if (
                        await tryPreference(
                            preference
                        )
                    ) {

                        state.selectedKey =
                            seatKey(
                                preference.row,
                                preference.seat
                            );

                        break;
                    }
                }

                state.selectionFinished =
                    true;
            }

            await new Promise(
                requestAnimationFrame
            );

            await new Promise(
                requestAnimationFrame
            );

            drawOutlines(
                preferences
            );
        }

        finally {
            state.running = false;
        }
    }


    const calibration =
        installUniversalSeatCalibration({

            getSiteKey() {

                const profile =
                    detectCinemaProfile();


                return profile
                    ? `cinemacity.${profile.id}`
                    : null;
            },

            detectRoom,

            pickPreference(
                event
            ) {

                const target =
                    event.target;


                if (
                    !(target instanceof Element)
                ) {
                    return null;
                }


                const group =
                    target.closest(
                        '#svg-seatmap g'
                    );


                if (!group) {
                    return null;
                }


                const rows =
                    buildSeatMap();


                for (
                    const row
                    of rows
                ) {

                    const seat =
                        row.seats.find(
                            item =>
                                item.group ===
                                group
                        );


                    if (seat) {

                        return {
                            row:
                                row.row,
                            seat:
                                seat.number
                        };
                    }
                }


                return null;
            },

            describePreference:
                preference =>
                    `R${preference.row}/M${preference.seat}`,

            onChanged() {

                // Nie dokładamy automatycznie nowego biletu po
                // kalibracji na bieżącej stronie. Odświeżamy tylko
                // ramki; nowa preferencja będzie auto-wybrana przy
                // kolejnym seansie/kontekście.
                state.selectionFinished =
                    true;


                state.selectedKey =
                    null;


                update();
            }

        });


    // ========================================================
    // OBSERVER
    // ========================================================

    let timer;

    const observer =
        new MutationObserver(
            mutationList => {

                const externalMutation =
                    mutationList.some(
                        mutation => {

                            const target =
                                mutation.target;

                            if (
                                target instanceof Element
                                &&
                                target.id?.startsWith(
                                    BOX_PREFIX
                                )
                            ) {
                                return false;
                            }

                            return true;
                        }
                    );

                if (!externalMutation) {
                    return;
                }

                clearTimeout(timer);

                timer =
                    setTimeout(
                        update,
                        250
                    );
            }
        );

    observer.observe(
        document.body,
        {
            childList: true,
            subtree: true
        }
    );


    // ========================================================
    // API
    // ========================================================

    exposeApi({

        version: SCRIPT_VERSION,

        cinema:
            'Cinema City Starogard / Korona',

        detectRoom,

        buildSeatMap,

        target(
            row,
            seat
        ) {

            return findSeat(
                row,
                seat
            );
        },

        status() {

            const context =
                getContext();

            if (!context) {
                return null;
            }

            return {
                cinemaId:
                    getCinemaId(),
                cinema:
                    context.cinema,
                profile:
                    context.profile,
                room:
                    context.room,
                selectedSeats:
                    getSelectedSeats()
                        .map(
                            record => ({
                                row:
                                    record.row,
                                seat:
                                    record.seat
                            })
                        ),
                preferences:
                    context.preferences.map(
                        (
                            preference,
                            index
                        ) => {

                            const record =
                                findSeat(
                                    preference.row,
                                    preference.seat
                                );

                            return {
                                priority:
                                    index + 1,
                                ...preference,
                                found:
                                    !!record,
                                description:
                                    getSeatDescription(
                                        record
                                    ),
                                selected:
                                    isSelected(
                                        preference.row,
                                        preference.seat
                                    ),
                                available:
                                    isAvailable(
                                        record
                                    ),
                                unavailable:
                                    isUnavailable(
                                        record
                                    )
                            };
                        }
                    )
            };
        },

        rehighlight() {

            const context =
                getContext();

            if (!context) {
                return false;
            }

            drawOutlines(
                context.preferences
            );

            return true;
        },

        retry() {

            state.selectionFinished =
                false;

            state.selectedKey =
                null;

            update();

            return true;
        }
    });


    // ========================================================
    // START
    // ========================================================

    setTimeout(update, 250);
    setTimeout(update, 800);
    setTimeout(update, 1600);
    setTimeout(update, 2800);

    log(
        `${SCRIPT_VERSION} Cinema City Starogard / Korona uruchomiona.`
    );
}




// ============================================================
// ============================================================
//
// CINEMA ONE
//
// Sala 1: VI4
// Sala 2: VI1
// Sala 3: VI1
// Sala 4: VI1
// Sala 5: VI1
// Sala 6: VIII10 -> VIII9
//
// Potwierdzony mechanizm:
// - lokalizacja po etykiecie rzędu i numerze miejsca w SVG,
// - auto-click: mousedown -> mouseup -> click,
// - wybór potwierdzany przez ltlRow + ltlSeat,
// - dostępność: biały fill tekstu SVG = miejsce dostępne,
// - przezroczysty fill tekstu SVG = miejsce zajęte/niedostępne,
// - ramki HTML nie modyfikują SVG.
//
// ============================================================
// ============================================================

function initCinemaOne() {

    const DEBUG = true;
    const AUTO_SELECT = true;

    const SELECT_CONFIRM_TIMEOUT_MS = 2200;
    const BOX_PREFIX =
        'cfs-cinemaone-outline-';

    const CONFIG = {

        '1': [
            { row: 'VI', seat: 4 }
        ],

        '2': [
            { row: 'VI', seat: 1 }
        ],

        '3': [
            { row: 'VI', seat: 1 }
        ],

        '4': [
            { row: 'VI', seat: 1 }
        ],

        '5': [
            { row: 'VI', seat: 1 }
        ],

        '6': [
            { row: 'VIII', seat: 10 },
            { row: 'VIII', seat: 9 }
        ]
    };


    const state = {
        context: null,
        running: false,
        selectionFinished: false,
        selectedKey: null
    };


    function log(...args) {

        if (DEBUG) {
            console.log(
                '[Cinema Seats][Cinema One]',
                ...args
            );
        }
    }




    const normalize = compactText;


    function seatKey(preference) {
        return (
            `${preference.row}:` +
            `${preference.seat}`
        );
    }


    // ========================================================
    // SALA
    // ========================================================

    function detectRoom() {

        const text =
            normalize(
                document.body
                    ?.innerText
            );

        const match =
            text.match(
                /\bSala\s+(\d+)\b/i
            );

        return match
            ? match[1]
            : null;
    }


    function getPreferences() {

        const room =
            detectRoom();

        if (!room) {
            return null;
        }

        const preferences =
            resolveSeatPreferences(
                'cinemaone',
                room,
                CONFIG[room] || null
            );

        if (!preferences) {
            return null;
        }

        return {
            room,
            preferences
        };
    }


    function syncContext(config) {

        const context =
            `${location.pathname}` +
            `${location.search}|` +
            `room:${config.room}`;

        if (
            state.context ===
            context
        ) {
            return;
        }

        state.context =
            context;

        state.selectionFinished =
            false;

        state.selectedKey =
            null;

        log(
            'Nowy kontekst:',
            context
        );
    }


    // ========================================================
    // WYBRANE BILETY
    // ========================================================

    function isSelected(row, seat) {

        const rowElements = [
            ...document.querySelectorAll(
                '[id$="ltlRow"]'
            )
        ];

        for (
            const rowElement
            of rowElements
        ) {

            if (
                normalize(
                    rowElement.textContent
                ) !==
                `Rząd: ${row}`
            ) {
                continue;
            }

            let container =
                rowElement.parentElement;

            // Szukamy pierwszego lokalnego rekordu,
            // który zawiera element ltlSeat.
            for (
                let level = 0;
                container &&
                container !== document.body &&
                level < 10;
                level++,
                container =
                    container.parentElement
            ) {

                const seatElements = [
                    ...container.querySelectorAll(
                        '[id$="ltlSeat"]'
                    )
                ];

                if (!seatElements.length) {
                    continue;
                }

                if (
                    seatElements.some(
                        element =>
                            normalize(
                                element.textContent
                            ) ===
                            `Miejsce: ${seat}`
                    )
                ) {
                    return true;
                }

                // To był lokalny rekord dla tego rzędu,
                // ale z innym miejscem. Sprawdzamy następny
                // element ltlRow zamiast kończyć całe wyszukiwanie.
                break;
            }
        }

        return false;
    }


    // ========================================================
    // WIDOCZNE TEKSTY
    // ========================================================

    function visibleTextsMatching(
        matcher
    ) {

        const walker =
            document.createTreeWalker(
                document.body,
                NodeFilter.SHOW_TEXT
            );

        const result = [];
        let node;

        while (
            (node = walker.nextNode())
        ) {

            const text =
                normalize(
                    node.nodeValue
                );

            if (!matcher(text)) {
                continue;
            }

            const range =
                document.createRange();

            range.selectNodeContents(
                node
            );

            const rect =
                range.getBoundingClientRect();

            if (
                rect.width <= 0 ||
                rect.height <= 0
            ) {
                continue;
            }

            result.push({
                node,
                text,
                x:
                    rect.left +
                    rect.width / 2,
                y:
                    rect.top +
                    rect.height / 2
            });
        }

        return result;
    }


    // ========================================================
    // RZĄD
    // ========================================================

    function findRowY(row) {

        const labels =
            visibleTextsMatching(
                text =>
                    text === row
            );

        if (!labels.length) {
            return null;
        }

        const groups = [];

        for (
            const item
            of labels
        ) {

            let group =
                groups.find(
                    candidate =>
                        Math.abs(
                            candidate.y -
                            item.y
                        ) < 6
                );

            if (!group) {
                group = {
                    y: item.y,
                    items: []
                };

                groups.push(group);
            }

            group.items.push(item);

            group.y =
                group.items.reduce(
                    (sum, element) =>
                        sum + element.y,
                    0
                ) /
                group.items.length;
        }

        groups.sort(
            (a, b) => {

                const ax =
                    a.items.map(
                        item => item.x
                    );

                const bx =
                    b.items.map(
                        item => item.x
                    );

                const spanA =
                    ax.length > 1
                        ? Math.max(...ax) -
                          Math.min(...ax)
                        : 0;

                const spanB =
                    bx.length > 1
                        ? Math.max(...bx) -
                          Math.min(...bx)
                        : 0;

                return spanB - spanA;
            }
        );

        return groups[0]?.y ?? null;
    }


    // ========================================================
    // FOTEL
    // ========================================================

    function findSeat(row, seat) {

        const rowY =
            findRowY(row);

        if (rowY === null) {
            return null;
        }

        const candidates =
            visibleTextsMatching(
                text => {

                    const match =
                        text.match(
                            /^(\d+)(?:[A-Za-z]+)?$/
                        );

                    return (
                        match &&
                        Number(match[1]) ===
                            Number(seat)
                    );
                }
            );

        candidates.sort(
            (a, b) =>
                Math.abs(
                    a.y - rowY
                ) -
                Math.abs(
                    b.y - rowY
                )
        );

        const target =
            candidates[0];

        if (!target) {
            return null;
        }

        const textElement =
            target.node.parentElement;

        if (
            !textElement ||
            textElement.tagName
                ?.toLowerCase() !==
                'text'
        ) {
            return null;
        }

        const hit =
            document.elementFromPoint(
                target.x,
                target.y
            );

        if (!hit) {
            return null;
        }

        const clickable =
            hit.closest(
                'button, a, [role="button"], [onclick]'
            ) ||
            hit;

        return {
            row,
            seat:
                Number(seat),
            target,
            textElement,
            clickable
        };
    }


    // ========================================================
    // DOSTĘPNOŚĆ
    // ========================================================

    function getTextFill(record) {

        if (!record?.textElement) {
            return '';
        }

        return (
            window.getComputedStyle(
                record.textElement
            ).fill || ''
        )
        .replace(/\s+/g, '')
        .toLowerCase();
    }


    function isAvailable(record) {

        if (!record?.textElement) {
            return false;
        }

        if (
            isSelected(
                record.row,
                record.seat
            )
        ) {
            return true;
        }

        const fill =
            getTextFill(record);

        // Testy Cinema One:
        // dostępne: rgb(255,255,255)
        // zajęte:   rgba(0,0,0,0)
        return (
            fill ===
                'rgb(255,255,255)' ||
            fill ===
                'rgba(255,255,255,1)'
        );
    }


    function isUnavailable(record) {

        if (!record?.textElement) {
            return true;
        }

        if (
            isSelected(
                record.row,
                record.seat
            )
        ) {
            return false;
        }

        return !isAvailable(record);
    }


    // ========================================================
    // CLICK
    // ========================================================

    function dispatchSeatClick(record) {

        dispatchPageClick(
            record.clickable,
            {
                x: record.target.x,
                y: record.target.y
            }
        );
    }


    async function waitForSelection(
        preference,
        timeout =
            SELECT_CONFIRM_TIMEOUT_MS
    ) {

        const started =
            performance.now();

        while (
            performance.now() -
            started < timeout
        ) {

            if (
                isSelected(
                    preference.row,
                    preference.seat
                )
            ) {
                return true;
            }

            await delay(50);
        }

        return false;
    }


    // ========================================================
    // AUTOSELECT + FALLBACK
    // ========================================================

    async function autoSelect(config) {

        if (
            !AUTO_SELECT ||
            state.selectionFinished
        ) {
            return false;
        }

        // Jeśli preferowane miejsce jest już wybrane,
        // nie klikamy niczego ponownie.
        for (
            const preference
            of config.preferences
        ) {

            if (
                isSelected(
                    preference.row,
                    preference.seat
                )
            ) {

                state.selectedKey =
                    seatKey(preference);

                state.selectionFinished =
                    true;

                log(
                    'Już wybrane:',
                    seatKey(preference)
                );

                return true;
            }
        }

        for (
            const preference
            of config.preferences
        ) {

            const record =
                findSeat(
                    preference.row,
                    preference.seat
                );

            if (!record) {

                log(
                    seatKey(preference),
                    'nie znaleziono'
                );

                continue;
            }

            if (!isAvailable(record)) {

                log(
                    seatKey(preference),
                    'niedostępne — pomijam bez klikania'
                );

                continue;
            }

            log(
                'Klikam',
                seatKey(preference)
            );

            dispatchSeatClick(record);

            const selected =
                await waitForSelection(
                    preference
                );

            if (selected) {

                state.selectedKey =
                    seatKey(preference);

                state.selectionFinished =
                    true;

                log(
                    'Potwierdzono',
                    seatKey(preference)
                );

                return true;
            }

            // Jeśli miejsce wyglądało na dostępne, ale klik
            // nie został potwierdzony, nie przechodzimy do
            // fallbacku. Chroni to przed zaznaczeniem 2 miejsc.
            log(
                seatKey(preference),
                'brak potwierdzenia — nie wybieram fallbacku'
            );

            return false;
        }

        state.selectionFinished =
            true;

        log(
            'Brak dostępnego preferowanego miejsca.'
        );

        return false;
    }


    // ========================================================
    // RAMKI HTML
    // ========================================================

    function ensureOutline(index) {

        const id =
            BOX_PREFIX + index;

        let box =
            document.getElementById(id);

        if (box) {
            return box;
        }

        box =
            document.createElement('div');

        box.id = id;

        const primary =
            index === 0;

        Object.assign(
            box.style,
            {
                position: 'absolute',
                width: '42px',
                height: '42px',
                boxSizing: 'border-box',
                ...outlineTheme(primary),
                borderRadius: '6px',
                pointerEvents: 'none',
                zIndex:
                    String(
                        2147483647 - index
                    ),
                display: 'none'
            }
        );

        document.body.appendChild(box);

        return box;
    }


    function removeOutlines() {

        document
            .querySelectorAll(
                `[id^="${BOX_PREFIX}"]`
            )
            .forEach(
                element =>
                    element.remove()
            );
    }


    function positionOutlines() {

        const config =
            getPreferences();

        if (!config) {
            removeOutlines();
            return;
        }

        config.preferences.forEach(
            (preference, index) => {

                const box =
                    ensureOutline(index);

                const record =
                    findSeat(
                        preference.row,
                        preference.seat
                    );

                if (!record) {
                    box.style.display =
                        'none';
                    return;
                }

                box.style.display =
                    'block';

                box.style.left =
                    `${
                        record.target.x +
                        window.scrollX -
                        21
                    }px`;

                box.style.top =
                    `${
                        record.target.y +
                        window.scrollY -
                        21
                    }px`;
            }
        );

        document
            .querySelectorAll(
                `[id^="${BOX_PREFIX}"]`
            )
            .forEach(
                element => {

                    const index =
                        Number(
                            element.id.slice(
                                BOX_PREFIX.length
                            )
                        );

                    if (
                        index >=
                        config.preferences.length
                    ) {
                        element.style.display =
                            'none';
                    }
                }
            );
    }


    // ========================================================
    // UPDATE
    // ========================================================

    async function update() {

        const config =
            getPreferences();

        if (!config) {
            removeOutlines();
            return;
        }

        syncContext(config);

        if (state.running) {
            return;
        }

        // Plan może pojawić się chwilę po document-idle.
        const firstRecord =
            findSeat(
                config.preferences[0].row,
                config.preferences[0].seat
            );

        if (!firstRecord) {
            return;
        }

        state.running = true;

        try {

            if (!state.selectionFinished) {
                await autoSelect(config);
            }

            await new Promise(
                requestAnimationFrame
            );

            await new Promise(
                requestAnimationFrame
            );

            positionOutlines();

        }

        finally {
            state.running = false;
        }
    }


    const calibration =
        installUniversalSeatCalibration({

            getSiteKey:
                () => 'cinemaone',

            detectRoom,

            pickPreference(
                event
            ) {

                const numeric =
                    visibleTextsMatching(
                        text =>
                            /^(\d+)(?:[A-Za-z]+)?$/
                                .test(text)
                    );


                if (!numeric.length) {
                    return null;
                }


                numeric.sort(
                    (a, b) => {

                        const da =
                            Math.hypot(
                                a.x - event.clientX,
                                a.y - event.clientY
                            );


                        const db =
                            Math.hypot(
                                b.x - event.clientX,
                                b.y - event.clientY
                            );


                        return da - db;
                    }
                );


                const nearest =
                    numeric[0];


                if (
                    Math.hypot(
                        nearest.x - event.clientX,
                        nearest.y - event.clientY
                    ) > 55
                ) {
                    return null;
                }


                const match =
                    nearest.text.match(
                        /^(\d+)/
                    );


                if (!match) {
                    return null;
                }


                const rows = [
                    'I', 'II', 'III', 'IV', 'V',
                    'VI', 'VII', 'VIII', 'IX', 'X',
                    'XI', 'XII', 'XIII', 'XIV', 'XV',
                    'XVI', 'XVII', 'XVIII', 'XIX', 'XX'
                ]
                    .map(
                        row => ({
                            row,
                            y:
                                findRowY(
                                    row
                                )
                        })
                    )
                    .filter(
                        item =>
                            item.y !== null
                    )
                    .sort(
                        (a, b) =>
                            Math.abs(
                                a.y -
                                nearest.y
                            )
                            -
                            Math.abs(
                                b.y -
                                nearest.y
                            )
                    );


                if (
                    !rows.length
                    ||
                    Math.abs(
                        rows[0].y -
                        nearest.y
                    ) > 35
                ) {
                    return null;
                }


                return {
                    row:
                        rows[0].row,
                    seat:
                        Number(
                            match[1]
                        )
                };
            },

            describePreference:
                preference =>
                    `${preference.row}${preference.seat}`,

            onChanged() {

                state.selectionFinished =
                    true;


                state.selectedKey =
                    null;


                update();
            }

        });


    // ========================================================
    // OBSERVER
    // ========================================================

    let timer;

    const observer =
        new MutationObserver(
            mutationList => {

                // Ignorujemy mutacje powodowane wyłącznie
                // przez nasze własne ramki.
                const externalMutation =
                    mutationList.some(
                        mutation => {

                            const target =
                                mutation.target;

                            if (
                                target instanceof Element &&
                                target.id?.startsWith(
                                    BOX_PREFIX
                                )
                            ) {
                                return false;
                            }

                            return true;
                        }
                    );

                if (!externalMutation) {
                    return;
                }

                clearTimeout(timer);

                timer =
                    setTimeout(
                        update,
                        250
                    );
            }
        );

    observer.observe(
        document.body,
        {
            childList: true,
            subtree: true
        }
    );


    window.addEventListener(
        'scroll',
        positionOutlines,
        {
            passive: true,
            capture: true
        }
    );

    window.addEventListener(
        'resize',
        positionOutlines,
        {
            passive: true
        }
    );


    // ========================================================
    // API
    // ========================================================

    exposeApi({

        version: SCRIPT_VERSION,

        cinema: 'Cinema One',

        detectRoom,

        target(row, seat) {
            return findSeat(row, seat);
        },

        status() {

            const config =
                getPreferences();

            if (!config) {
                return null;
            }

            return {
                room: config.room,
                preferences:
                    config.preferences.map(
                        (preference, index) => {

                            const record =
                                findSeat(
                                    preference.row,
                                    preference.seat
                                );

                            return {
                                priority: index + 1,
                                ...preference,
                                found:
                                    !!record?.textElement,
                                fill:
                                    getTextFill(record),
                                selected:
                                    isSelected(
                                        preference.row,
                                        preference.seat
                                    ),
                                available:
                                    isAvailable(record),
                                unavailable:
                                    isUnavailable(record)
                            };
                        }
                    )
            };
        },

        rehighlight:
            positionOutlines,

        retry() {

            state.selectionFinished =
                false;

            state.selectedKey =
                null;

            update();

            return true;
        }
    });


    // ========================================================
    // START
    // ========================================================

    setTimeout(update, 250);
    setTimeout(update, 700);
    setTimeout(update, 1400);
    setTimeout(update, 2600);

    log(
        `${SCRIPT_VERSION} Cinema One uruchomiona.`
    );
}


// ============================================================
// ============================================================
//
// HELIOS — TRÓJMIASTO
//
// Kina:
// - GDAŃSK Galeria Metropolia — sale 1–7
// - GDAŃSK Forum             — sale 1–9
// - GDYNIA Centrum Riviera   — sale 1–8
//
// Mechanizm potwierdzony testami na wszystkich 3 lokalizacjach:
// - mapa sali rekonstruowana z widocznych button.seat,
// - rzędy grupowane po współrzędnej Y,
// - dostępność: klasa "free",
// - klik: mousedown -> mouseup -> click,
// - potwierdzenie wyboru:
//   app-selected-seats .seat -> "Rząd: X, miejsce: Y",
// - ramki są zewnętrznymi elementami HTML i nie modyfikują foteli.
//
// ============================================================
// ============================================================

function initHelios() {

    const DEBUG = true;
    const AUTO_SELECT = true;

    const MAP_ROW_TOLERANCE = 8;

    const INITIAL_SELECT_DELAY_MS = 700;
    const SELECT_CONFIRM_TIMEOUT_MS = 1200;
    const SELECT_RETRY_DELAY_MS = 400;
    const MAX_SELECT_ATTEMPTS = 5;

    const BOX_PREFIX =
        'cfs-helios-outline-';


    // ========================================================
    // KONFIGURACJA — 24 SALE
    // ========================================================

    const CINEMAS = [

        {
            key: 'metropolia',
            name: 'GDAŃSK Galeria Metropolia',
            cinemaId:
                'd09e2607-693f-479f-8deb-59a18add40eb',
            aliases: [
                'GDAŃSK Galeria Metropolia',
                'Gdansk Galeria Metropolia',
                'Galeria Metropolia'
            ],
            rooms: {
                '1': [
                    { row: 6, seat: 7 }
                ],
                '2': [
                    { row: 6, seat: 1 }
                ],
                '3': [
                    { row: 6, seat: 1 }
                ],
                '4': [
                    { row: 7, seat: 5 }
                ],
                '5': [
                    { row: 6, seat: 1 }
                ],
                '6': [
                    { row: 6, seat: 1 }
                ],
                '7': [
                    { row: 7, seat: 8 }
                ]
            }
        },


        {
            key: 'forum',
            name: 'GDAŃSK Forum',
            cinemaId:
                '60cfe883-55aa-4e28-be7f-233f589a34cb',
            aliases: [
                'GDAŃSK Forum',
                'Gdansk Forum',
                'Forum Gdańsk',
                'Forum Gdansk'
            ],
            rooms: {
                '1': [
                    { row: 7, seat: 5 },
                    { row: 8, seat: 8 }
                ],
                '2': [
                    { row: 6, seat: 1 }
                ],
                '3': [
                    { row: 6, seat: 1 }
                ],
                '4': [
                    { row: 6, seat: 3 }
                ],
                '5': [
                    { row: 6, seat: 1 }
                ],
                '6': [
                    { row: 6, seat: 1 }
                ],
                '7': [
                    { row: 6, seat: 1 }
                ],
                '8': [
                    { row: 6, seat: 1 }
                ],
                '9': [
                    { row: 6, seat: 9 }
                ]
            }
        },


        {
            key: 'riviera',
            name: 'GDYNIA Centrum Riviera',
            cinemaId:
                '0bdb21cd-cf7d-4efb-829f-d1913a666b83',
            aliases: [
                'GDYNIA Centrum Riviera',
                'Gdynia Centrum Riviera',
                'Centrum Riviera'
            ],
            rooms: {
                '1': [
                    { row: 11, seat: 15 },
                    { row: 10, seat: 15 },
                    { row: 9, seat: 14 }
                ],
                '2': [
                    { row: 5, seat: 7 }
                ],
                '3': [
                    { row: 6, seat: 12 }
                ],
                '4': [
                    { row: 6, seat: 1 }
                ],
                '5': [
                    { row: 6, seat: 10 }
                ],
                '6': [
                    { row: 8, seat: 8 }
                ],
                '7': [
                    { row: 6, seat: 1 }
                ],
                '8': [
                    { row: 6, seat: 1 }
                ]
            }
        }

    ];


    // ========================================================
    // STAN
    // ========================================================

    const state = {
        context: null,
        running: false,
        selectionFinished: false,
        selectedKey: null
    };


    function log(...args) {

        if (DEBUG) {
            console.log(
                '[Cinema Seats][Helios]',
                ...args
            );
        }
    }




    const normalize = compactText;


    // ========================================================
    // KINO / SALA
    // ========================================================

    function detectCinemaConfig() {

        const cinemaId =
            new URLSearchParams(
                location.search
            ).get('cinemaId');

        if (cinemaId) {

            const byId =
                CINEMAS.find(
                    cinema =>
                        cinema.cinemaId === cinemaId
                );

            if (byId) {
                return byId;
            }
        }


        const text =
            normalize(
                document.body?.innerText
            ).toLowerCase();

        for (
            const cinema
            of CINEMAS
        ) {

            const found =
                cinema.aliases.some(
                    alias =>
                        text.includes(
                            alias.toLowerCase()
                        )
                );

            if (found) {
                return cinema;
            }
        }

        return null;
    }


    function detectCinema() {
        return (
            detectCinemaConfig()?.name ||
            null
        );
    }


    function detectRoom() {

        const text =
            normalize(
                document.body?.innerText
            );

        const match =
            text.match(
                /Sala:\s*Sala\s*(\d+)/i
            )
            ||
            text.match(
                /Sala:\s*(\d+)/i
            );

        return match
            ? String(match[1])
            : null;
    }


    function getPreferences() {

        const cinema =
            detectCinemaConfig();

        const room =
            detectRoom();

        if (
            !cinema ||
            !room
        ) {
            return null;
        }

        const preferences =
            resolveSeatPreferences(
                `helios.${cinema.key}`,
                room,
                cinema.rooms?.[room] || null
            );

        if (!preferences) {
            return null;
        }

        return {
            cinema,
            room,
            preferences
        };
    }


    // ========================================================
    // KONTEKST
    // ========================================================

    function removeOutlines() {

        document
            .querySelectorAll(
                `[id^="${BOX_PREFIX}"]`
            )
            .forEach(
                element => element.remove()
            );
    }


    function syncContext(config) {

        const context =
            `${location.href}|` +
            `${config.cinema.key}|` +
            `${config.room}`;

        if (
            state.context === context
        ) {
            return;
        }

        state.context = context;
        state.running = false;
        state.selectionFinished = false;
        state.selectedKey = null;

        removeOutlines();

        log(
            'Nowy kontekst:',
            config.cinema.name,
            `Sala ${config.room}`
        );
    }


    // ========================================================
    // REKONSTRUKCJA MAPY SALI
    // ========================================================

    function buildSeatMap() {

        const walker =
            document.createTreeWalker(
                document.body,
                NodeFilter.SHOW_TEXT
            );

        const seats = [];

        let node;

        while (
            (node = walker.nextNode())
        ) {

            const text =
                normalize(
                    node.nodeValue
                );

            if (
                !/^\d+$/.test(text)
            ) {
                continue;
            }


            const range =
                document.createRange();

            range.selectNodeContents(node);

            const rect =
                range.getBoundingClientRect();

            if (
                rect.width <= 0 ||
                rect.height <= 0
            ) {
                continue;
            }


            const button =
                node.parentElement
                    ?.closest(
                        'button.seat'
                    );

            if (!button) {
                continue;
            }


            const buttonRect =
                button.getBoundingClientRect();

            if (
                buttonRect.width <= 0 ||
                buttonRect.height <= 0
            ) {
                continue;
            }


            seats.push({
                number: Number(text),
                x:
                    rect.left +
                    rect.width / 2,
                y:
                    rect.top +
                    rect.height / 2,
                button,
                node
            });
        }


        seats.sort(
            (a, b) => a.y - b.y
        );

        const rows = [];

        for (
            const seat
            of seats
        ) {

            let row =
                rows.find(
                    candidate =>
                        Math.abs(
                            candidate.y -
                            seat.y
                        ) <=
                        MAP_ROW_TOLERANCE
                );

            if (!row) {

                row = {
                    y: seat.y,
                    seats: []
                };

                rows.push(row);
            }


            row.seats.push(seat);

            row.y =
                row.seats.reduce(
                    (sum, item) =>
                        sum + item.y,
                    0
                )
                /
                row.seats.length;
        }


        rows.sort(
            (a, b) => a.y - b.y
        );

        rows.forEach(
            (row, index) => {

                row.row =
                    index + 1;

                row.seats.sort(
                    (a, b) =>
                        a.x - b.x
                );
            }
        );

        return rows;
    }


    function findSeat(
        rowNumber,
        seatNumber,
        rows = null
    ) {

        const map =
            rows || buildSeatMap();

        const row =
            map.find(
                item =>
                    item.row ===
                    Number(rowNumber)
            );

        if (!row) {
            return null;
        }


        const seat =
            row.seats.find(
                item =>
                    item.number ===
                    Number(seatNumber)
            );

        if (!seat) {
            return null;
        }


        return {
            row: Number(rowNumber),
            seat: Number(seatNumber),
            ...seat
        };
    }


    function seatKey(preference) {
        return (
            `${preference.row}:${preference.seat}`
        );
    }


    // ========================================================
    // WYBRANE MIEJSCA — PEWNE ŹRÓDŁO HELIOSA
    // ========================================================

    function isSelected(
        row,
        seat
    ) {

        const wanted =
            `Rząd: ${Number(row)}, ` +
            `miejsce: ${Number(seat)}`;

        return [
            ...document.querySelectorAll(
                'app-selected-seats .seat'
            )
        ]
        .some(
            element =>
                normalize(
                    element.textContent
                ) === wanted
        );
    }


    // ========================================================
    // DOSTĘPNOŚĆ
    // ========================================================

    function isAvailable(record) {

        if (!record?.button) {
            return false;
        }

        if (
            isSelected(
                record.row,
                record.seat
            )
        ) {
            return true;
        }

        return (
            record.button
                .classList
                .contains('free')
            &&
            !record.button.disabled
            &&
            record.button
                .getAttribute(
                    'aria-disabled'
                ) !== 'true'
        );
    }


    function isUnavailable(record) {

        if (!record?.button) {
            return true;
        }

        if (
            isSelected(
                record.row,
                record.seat
            )
        ) {
            return false;
        }

        return !isAvailable(record);
    }


    // ========================================================
    // CLICK
    // ========================================================

    function dispatchSeatClick(record) {

        dispatchPageClick(
            record.button,
            {
                x: record.x,
                y: record.y
            }
        );
    }


    async function waitForSelection(
        preference,
        timeout =
            SELECT_CONFIRM_TIMEOUT_MS
    ) {

        const started =
            performance.now();

        while (
            performance.now() - started <
            timeout
        ) {

            if (
                isSelected(
                    preference.row,
                    preference.seat
                )
            ) {
                return true;
            }

            await delay(50);
        }

        return false;
    }


    // ========================================================
    // RETRY JEDNEGO MIEJSCA
    // ========================================================

    async function selectPreferenceWithRetry(
        preference
    ) {

        for (
            let attempt = 1;
            attempt <= MAX_SELECT_ATTEMPTS;
            attempt++
        ) {

            if (
                isSelected(
                    preference.row,
                    preference.seat
                )
            ) {
                return {
                    success: true,
                    status: 'already-selected'
                };
            }


            const record =
                findSeat(
                    preference.row,
                    preference.seat
                );

            if (!record?.button) {

                if (
                    attempt <
                    MAX_SELECT_ATTEMPTS
                ) {
                    await delay(
                        SELECT_RETRY_DELAY_MS
                    );
                    continue;
                }

                return {
                    success: false,
                    status: 'missing'
                };
            }


            if (!isAvailable(record)) {
                return {
                    success: false,
                    status: 'unavailable'
                };
            }


            log(
                `Klikam R${preference.row}/M${preference.seat} ` +
                `(próba ${attempt}/${MAX_SELECT_ATTEMPTS})`
            );

            dispatchSeatClick(record);


            const selected =
                await waitForSelection(
                    preference
                );

            if (selected) {
                return {
                    success: true,
                    status: 'selected'
                };
            }


            if (
                attempt <
                MAX_SELECT_ATTEMPTS
            ) {
                await delay(
                    SELECT_RETRY_DELAY_MS
                );
            }
        }


        return {
            success: false,
            status: 'not-selected'
        };
    }


    // ========================================================
    // AUTOSELECT + FALLBACKI
    // ========================================================

    async function autoSelect(config) {

        if (
            !AUTO_SELECT ||
            state.selectionFinished
        ) {
            return false;
        }


        // ----------------------------------------------------
        // Jeśli któreś preferowane miejsce już jest wybrane,
        // absolutnie nie klikamy żadnego następnego.
        // ----------------------------------------------------

        for (
            const preference
            of config.preferences
        ) {

            if (
                isSelected(
                    preference.row,
                    preference.seat
                )
            ) {

                state.selectedKey =
                    seatKey(preference);

                state.selectionFinished =
                    true;

                log(
                    `Już wybrane: ` +
                    `R${preference.row}/M${preference.seat}`
                );

                return true;
            }
        }


        await delay(
            INITIAL_SELECT_DELAY_MS
        );


        // Po opóźnieniu jeszcze raz sprawdzamy,
        // czy strona nie przywróciła wyboru sama.
        for (
            const preference
            of config.preferences
        ) {

            if (
                isSelected(
                    preference.row,
                    preference.seat
                )
            ) {

                state.selectedKey =
                    seatKey(preference);

                state.selectionFinished =
                    true;

                return true;
            }
        }


        for (
            const preference
            of config.preferences
        ) {

            const result =
                await selectPreferenceWithRetry(
                    preference
                );

            log(
                `R${preference.row}/M${preference.seat}:`,
                result.status
            );


            if (result.success) {

                state.selectedKey =
                    seatKey(preference);

                state.selectionFinished =
                    true;

                return true;
            }


            // Fallback przechodzi dalej wyłącznie wtedy,
            // gdy bieżące miejsce jest jednoznacznie
            // nieobecne albo niedostępne.
            // Jeśli miejsce było dostępne, ale klik z jakiegoś
            // powodu nie został potwierdzony, NIE wybieramy
            // kolejnego miejsca, aby nie zaznaczyć dwóch foteli.
            if (
                result.status ===
                    'not-selected'
            ) {
                return false;
            }
        }


        state.selectionFinished =
            true;

        log(
            'Brak dostępnego preferowanego miejsca.'
        );

        return false;
    }


    // ========================================================
    // RAMKI HTML
    // ========================================================

    function ensureOutline(index) {

        const id =
            BOX_PREFIX + index;

        let box =
            document.getElementById(id);

        if (box) {
            return box;
        }


        box =
            document.createElement('div');

        box.id = id;

        const primary =
            index === 0;


        Object.assign(
            box.style,
            {
                position: 'absolute',
                width: '42px',
                height: '42px',
                boxSizing: 'border-box',
                ...outlineTheme(primary),
                borderRadius: '6px',
                pointerEvents: 'none',
                zIndex:
                    String(
                        2147483647 - index
                    ),
                display: 'none'
            }
        );

        document.body.appendChild(box);

        return box;
    }


    function positionOutlines() {

        const config =
            getPreferences();

        if (!config) {
            removeOutlines();
            return;
        }


        const rows =
            buildSeatMap();

        config.preferences.forEach(
            (preference, index) => {

                const box =
                    ensureOutline(index);

                const record =
                    findSeat(
                        preference.row,
                        preference.seat,
                        rows
                    );

                if (!record) {
                    box.style.display =
                        'none';
                    return;
                }


                box.style.display =
                    'block';

                box.style.left =
                    `${
                        record.x +
                        window.scrollX -
                        21
                    }px`;

                box.style.top =
                    `${
                        record.y +
                        window.scrollY -
                        21
                    }px`;
            }
        );


        // Jeśli poprzednia sala miała więcej fallbacków,
        // chowamy zbędne stare ramki.
        document
            .querySelectorAll(
                `[id^="${BOX_PREFIX}"]`
            )
            .forEach(
                element => {

                    const index =
                        Number(
                            element.id
                                .slice(
                                    BOX_PREFIX.length
                                )
                        );

                    if (
                        index >=
                        config.preferences.length
                    ) {
                        element.style.display =
                            'none';
                    }
                }
            );
    }


    // ========================================================
    // UPDATE
    // ========================================================

    async function update() {

        const config =
            getPreferences();

        if (!config) {
            removeOutlines();
            return;
        }


        syncContext(config);

        if (state.running) {
            return;
        }


        const rows =
            buildSeatMap();

        if (!rows.length) {
            return;
        }


        state.running = true;

        try {

            if (!state.selectionFinished) {
                await autoSelect(config);
            }


            await new Promise(
                requestAnimationFrame
            );

            await new Promise(
                requestAnimationFrame
            );

            positionOutlines();

        }

        finally {
            state.running = false;
        }
    }


    const calibration =
        installUniversalSeatCalibration({

            getSiteKey() {

                const cinema =
                    detectCinemaConfig();


                return cinema
                    ? `helios.${cinema.key}`
                    : null;
            },

            detectRoom,

            pickPreference(
                event
            ) {

                const target =
                    event.target;


                if (
                    !(target instanceof Element)
                ) {
                    return null;
                }


                const button =
                    target.closest(
                        'button.seat'
                    );


                if (!button) {
                    return null;
                }


                const rows =
                    buildSeatMap();


                for (
                    const row
                    of rows
                ) {

                    const seat =
                        row.seats.find(
                            item =>
                                item.button ===
                                button
                        );


                    if (seat) {

                        return {
                            row:
                                row.row,
                            seat:
                                seat.number
                        };
                    }
                }


                return null;
            },

            describePreference:
                preference =>
                    `R${preference.row}/M${preference.seat}`,

            onChanged() {

                state.selectionFinished =
                    true;


                state.selectedKey =
                    null;


                update();
            }

        });


    // ========================================================
    // OBSERVER
    // ========================================================

    let timer;

    const observer =
        new MutationObserver(
            () => {

                clearTimeout(timer);

                timer =
                    setTimeout(
                        update,
                        250
                    );
            }
        );

    observer.observe(
        document.body,
        {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: [
                'class',
                'disabled',
                'aria-disabled'
            ]
        }
    );


    // ========================================================
    // SCROLL / RESIZE
    // ========================================================

    window.addEventListener(
        'scroll',
        positionOutlines,
        {
            passive: true,
            capture: true
        }
    );

    window.addEventListener(
        'resize',
        positionOutlines,
        {
            passive: true
        }
    );


    // ========================================================
    // API
    // ========================================================

    exposeApi({

        version: SCRIPT_VERSION,

        cinema: 'Helios Trójmiasto',

        detectCinema,

        detectRoom,

        map() {
            return buildSeatMap()
                .map(
                    row => ({
                        row: row.row,
                        seats:
                            row.seats.map(
                                seat =>
                                    seat.number
                            )
                    })
                );
        },

        targets() {

            const config =
                getPreferences();

            if (!config) {
                return [];
            }

            const rows =
                buildSeatMap();

            return config.preferences.map(
                (preference, index) => ({
                    priority: index + 1,
                    ...preference,
                    record:
                        findSeat(
                            preference.row,
                            preference.seat,
                            rows
                        )
                })
            );
        },

        status() {

            const config =
                getPreferences();

            if (!config) {
                return null;
            }

            const rows =
                buildSeatMap();

            return {
                cinema:
                    config.cinema.name,
                room:
                    config.room,
                preferences:
                    config.preferences.map(
                        (preference, index) => {

                            const record =
                                findSeat(
                                    preference.row,
                                    preference.seat,
                                    rows
                                );

                            return {
                                priority:
                                    index + 1,
                                ...preference,
                                found:
                                    !!record?.button,
                                selected:
                                    isSelected(
                                        preference.row,
                                        preference.seat
                                    ),
                                available:
                                    isAvailable(record),
                                unavailable:
                                    isUnavailable(record)
                            };
                        }
                    )
            };
        },

        rehighlight:
            positionOutlines,

        retry() {

            state.selectionFinished =
                false;

            state.selectedKey =
                null;

            update();

            return true;
        }

    });


    // ========================================================
    // START
    // ========================================================

    setTimeout(update, 300);
    setTimeout(update, 1200);
    setTimeout(update, 2500);
    setTimeout(update, 5000);

    log(
        `${SCRIPT_VERSION} Helios uruchomiony.`
    );
}


// ============================================================
// ============================================================
//
// IKM — INSTYTUT KULTURY MIEJSKIEJ
//
// PRIMARY:  rząd VIII / miejsce 9
// FALLBACK: rząd VII  / miejsce 9
//
// iKSORIS / SVG:
// - w           = dostępne,
// - z           = niedostępne,
// - ui-selected = wybrane.
//
// Ważne:
// - fallback wybieramy tylko wtedy, gdy PRIMARY jest
//   jednoznacznie niedostępne,
// - najpierw auto-select na czystym SVG,
// - potem zewnętrzne ramki HTML,
// - bez reloadu,
// - bez modyfikowania SVG.
//
// ============================================================
// ============================================================

function initIKM() {

    const DEBUG = true;
    const AUTO_SELECT = true;

    const DEFAULT_PREFERENCES = [
        {
            row: 'VIII',
            seat: 9
        },
        {
            row: 'VII',
            seat: 9
        }
    ];


    function getPreferences() {

        const preferences =
            resolveSeatPreferences(
                'ikm',
                'main',
                DEFAULT_PREFERENCES
            )
            ||
            DEFAULT_PREFERENCES;


        return preferences.map(
            (preference, index) => ({
                ...preference,
                type:
                    index === 0
                        ? 'primary'
                        : 'fallback'
            })
        );
    }

    const PRIMARY_BOX_ID =
        'cfs-ikm-primary-outline';

    const FALLBACK_BOX_ID =
        'cfs-ikm-fallback-outline';

    const INITIAL_SELECT_DELAY_MS = 700;
    const SELECT_CONFIRM_TIMEOUT_MS = 900;
    const SELECT_RETRY_DELAY_MS = 450;
    const MAX_SELECT_ATTEMPTS = 5;

    const state = {
        context: null,
        running: false,
        selectionFinished: false,
        selectedKey: null
    };


    function log(...args) {

        if (DEBUG) {
            console.log(
                '[Cinema Seats][IKM]',
                ...args
            );
        }
    }




    // ========================================================
    // WIDOCZNE WĘZŁY TEKSTOWE
    // ========================================================

    function visibleTexts(value) {

        const walker =
            document.createTreeWalker(
                document.body,
                NodeFilter.SHOW_TEXT
            );

        const result = [];
        let node;

        while ((node = walker.nextNode())) {

            if (
                (node.nodeValue || '')
                    .replace(/\s+/g, ' ')
                    .trim() !== String(value)
            ) {
                continue;
            }

            const range =
                document.createRange();

            range.selectNodeContents(node);

            const rect =
                range.getBoundingClientRect();

            if (
                rect.width > 0 &&
                rect.height > 0
            ) {
                result.push({
                    node,
                    x: rect.left + rect.width / 2,
                    y: rect.top + rect.height / 2
                });
            }
        }

        return result;
    }


    function median(values) {

        if (!values.length) {
            return null;
        }

        const sorted =
            [...values].sort(
                (a, b) => a - b
            );

        const middle =
            Math.floor(sorted.length / 2);

        return (
            sorted.length % 2
                ? sorted[middle]
                : (
                    sorted[middle - 1] +
                    sorted[middle]
                ) / 2
        );
    }


    // ========================================================
    // POZIOM RZĘDU
    // ========================================================

    function findRowY(row) {

        const labels =
            visibleTexts(row);

        if (!labels.length) {
            return null;
        }

        return median(
            labels.map(
                item => item.y
            )
        );
    }


    // ========================================================
    // ZNAJDŹ MIEJSCE
    // ========================================================

    function findSeat(
        row,
        seatNumber
    ) {

        const rowY =
            findRowY(row);

        if (rowY === null) {
            return null;
        }

        const numbers =
            visibleTexts(seatNumber);

        numbers.sort(
            (a, b) =>
                Math.abs(a.y - rowY) -
                Math.abs(b.y - rowY)
        );

        const target =
            numbers[0];

        if (!target) {
            return null;
        }

        const textElement =
            target.node.parentElement;

        if (
            !textElement ||
            textElement.tagName
                ?.toLowerCase() !== 'text'
        ) {
            return null;
        }

        return {
            row: String(row),
            seat: Number(seatNumber),
            target,
            textElement
        };
    }


    function seatKey(preference) {
        return (
            `${preference.row}:${preference.seat}`
        );
    }


    // ========================================================
    // STANY iKSORIS
    // ========================================================

    function isSelected(record) {

        return Boolean(
            record
                ?.textElement
                ?.classList
                .contains('ui-selected')
        );
    }


    function isUnavailable(record) {

        return Boolean(
            record
                ?.textElement
                ?.classList
                .contains('z')
        );
    }


    function isAvailable(record) {

        if (!record?.textElement) {
            return false;
        }

        if (isSelected(record)) {
            return true;
        }

        return (
            record.textElement
                .classList
                .contains('w')
            &&
            !isUnavailable(record)
        );
    }


    // ========================================================
    // KONTEKST
    // ========================================================

    function syncContext() {

        const context =
            location.href;

        if (state.context === context) {
            return;
        }

        state.context = context;
        state.running = false;
        state.selectionFinished = false;
        state.selectedKey = null;

        document
            .getElementById(PRIMARY_BOX_ID)
            ?.remove();

        document
            .getElementById(FALLBACK_BOX_ID)
            ?.remove();

        log(
            'Nowy kontekst:',
            context
        );
    }


    // ========================================================
    // KLIK SVG
    // ========================================================

    function dispatchSeatClick(textElement) {

        dispatchPageClick(
            textElement
        );
    }


    async function waitForSelection(
        preference,
        timeout = SELECT_CONFIRM_TIMEOUT_MS
    ) {

        const started =
            performance.now();

        while (
            performance.now() - started <
            timeout
        ) {
            const fresh =
                findSeat(
                    preference.row,
                    preference.seat
                );

            if (isSelected(fresh)) {
                return true;
            }

            await delay(50);
        }

        return false;
    }


    // ========================================================
    // PRÓBA WYBORU JEDNEGO MIEJSCA Z RETRY
    // ========================================================

    async function selectPreferenceWithRetry(
        preference
    ) {

        for (
            let attempt = 1;
            attempt <= MAX_SELECT_ATTEMPTS;
            attempt++
        ) {

            const record =
                findSeat(
                    preference.row,
                    preference.seat
                );

            if (!record?.textElement) {
                await delay(
                    SELECT_RETRY_DELAY_MS
                );
                continue;
            }

            if (isSelected(record)) {
                return true;
            }

            if (isUnavailable(record)) {
                return false;
            }

            if (!isAvailable(record)) {
                await delay(
                    SELECT_RETRY_DELAY_MS
                );
                continue;
            }

            log(
                `Auto-select ${preference.row}/${preference.seat}, ` +
                `próba ${attempt}/${MAX_SELECT_ATTEMPTS}`
            );

            dispatchSeatClick(
                record.textElement
            );

            if (
                await waitForSelection(
                    preference
                )
            ) {
                return true;
            }

            await delay(
                SELECT_RETRY_DELAY_MS
            );
        }

        return false;
    }


    // ========================================================
    // AUTO-SELECT
    //
    // PRIMARY VIII9 ma pierwszeństwo.
    // FALLBACK VII9 wybieramy tylko, gdy VIII9 ma klasę z,
    // czyli jest jednoznacznie niedostępne.
    // ========================================================

    async function autoSelect() {

        if (!AUTO_SELECT) {
            return false;
        }


        const preferences =
            getPreferences();


        if (!preferences.length) {
            return false;
        }


        // Bezpieczeństwo: jeśli którekolwiek z naszych miejsc
        // jest już wybrane, nie klikamy drugiego.
        for (
            const preference
            of preferences
        ) {

            const record =
                findSeat(
                    preference.row,
                    preference.seat
                );


            if (isSelected(record)) {

                state.selectedKey =
                    seatKey(preference);


                state.selectionFinished =
                    true;


                log(
                    `Już zaznaczone: ${preference.row}/${preference.seat}`
                );


                return true;
            }
        }


        if (state.selectionFinished) {
            return false;
        }


        await delay(
            INITIAL_SELECT_DELAY_MS
        );


        const primary =
            preferences[0];


        const primaryRecord =
            findSeat(
                primary.row,
                primary.seat
            );


        if (!primaryRecord?.textElement) {
            return false;
        }


        if (isSelected(primaryRecord)) {

            state.selectedKey =
                seatKey(primary);


            state.selectionFinished =
                true;


            return true;
        }


        // PRIMARY jest dostępne -> próbujemy wyłącznie PRIMARY.
        if (isAvailable(primaryRecord)) {

            const selected =
                await selectPreferenceWithRetry(
                    primary
                );


            if (selected) {

                state.selectedKey =
                    seatKey(primary);


                state.selectionFinished =
                    true;


                log(
                    `✓ Zaznaczono ${primary.row}/${primary.seat}`
                );


                return true;
            }


            log(
                `${primary.row}/${primary.seat} jest dostępne, ` +
                'ale auto-click nie został potwierdzony. ' +
                'Nie wybieram fallbacku.'
            );


            return false;
        }


        // FALLBACK tylko wtedy, gdy PRIMARY jest jawnie zablokowane.
        if (isUnavailable(primaryRecord)) {

            const fallback =
                preferences[1];


            if (!fallback) {

                state.selectionFinished =
                    true;


                log(
                    'PRIMARY niedostępne, brak miejsca alternatywnego.'
                );


                return false;
            }


            const fallbackRecord =
                findSeat(
                    fallback.row,
                    fallback.seat
                );


            if (!fallbackRecord?.textElement) {
                return false;
            }


            if (isSelected(fallbackRecord)) {

                state.selectedKey =
                    seatKey(fallback);


                state.selectionFinished =
                    true;


                return true;
            }


            if (isUnavailable(fallbackRecord)) {

                state.selectionFinished =
                    true;


                log(
                    'PRIMARY i FALLBACK są niedostępne.'
                );


                return false;
            }


            if (!isAvailable(fallbackRecord)) {
                return false;
            }


            const selected =
                await selectPreferenceWithRetry(
                    fallback
                );


            if (selected) {

                state.selectedKey =
                    seatKey(fallback);


                state.selectionFinished =
                    true;


                log(
                    `✓ Zaznaczono fallback ${fallback.row}/${fallback.seat}`
                );


                return true;
            }


            return false;
        }


        return false;
    }


    // ========================================================
    // RAMKI HTML — NIE DOTYKAJĄ SVG
    // ========================================================

    function ensureOutline(preference) {

        const primary =
            preference.type === 'primary';

        const id =
            primary
                ? PRIMARY_BOX_ID
                : FALLBACK_BOX_ID;

        let box =
            document.getElementById(id);

        if (box) {
            return box;
        }

        box =
            document.createElement('div');

        box.id = id;

        Object.assign(
            box.style,
            {
                position: 'absolute',
                width: '34px',
                height: '34px',
                boxSizing: 'border-box',
                ...outlineTheme(primary),
                borderRadius: '5px',
                pointerEvents: 'none',
                zIndex:
                    primary
                        ? '2147483647'
                        : '2147483646',
                display: 'none'
            }
        );

        document.body.appendChild(box);

        return box;
    }


    function positionOutline(preference) {

        const box =
            ensureOutline(preference);

        const record =
            findSeat(
                preference.row,
                preference.seat
            );

        if (!record?.target) {
            box.style.display = 'none';
            return false;
        }

        const WIDTH = 34;
        const HEIGHT = 34;

        box.style.display = 'block';

        box.style.left =
            `${
                record.target.x +
                window.scrollX -
                WIDTH / 2
            }px`;

        box.style.top =
            `${
                record.target.y +
                window.scrollY -
                HEIGHT / 2
            }px`;

        return true;
    }


    function positionOutlines() {

        const preferences =
            getPreferences();


        for (
            const preference
            of preferences
        ) {
            positionOutline(
                preference
            );
        }


        if (
            preferences.length < 2
        ) {

            document
                .getElementById(
                    FALLBACK_BOX_ID
                )
                ?.style
                .setProperty(
                    'display',
                    'none'
                );
        }
    }


    // ========================================================
    // UPDATE
    // ========================================================

    async function update() {

        syncContext();

        if (state.running) {
            return;
        }

        const preferences =
            getPreferences();


        const primaryPreference =
            preferences[0];


        const fallbackPreference =
            preferences[1];


        const primary =
            primaryPreference
                ? findSeat(
                    primaryPreference.row,
                    primaryPreference.seat
                )
                : null;


        const fallback =
            fallbackPreference
                ? findSeat(
                    fallbackPreference.row,
                    fallbackPreference.seat
                )
                : null;


        if (!primary && !fallback) {

            document
                .getElementById(PRIMARY_BOX_ID)
                ?.style
                .setProperty(
                    'display',
                    'none'
                );

            document
                .getElementById(FALLBACK_BOX_ID)
                ?.style
                .setProperty(
                    'display',
                    'none'
                );

            return;
        }

        state.running = true;

        try {

            if (!state.selectionFinished) {
                await autoSelect();
            }

            await new Promise(
                requestAnimationFrame
            );

            await new Promise(
                requestAnimationFrame
            );

            positionOutlines();

        }

        finally {
            state.running = false;
        }
    }


    const calibration =
        installUniversalSeatCalibration({

            getSiteKey:
                () => 'ikm',

            detectRoom:
                () => 'main',

            pickPreference(
                event
            ) {

                const candidates = [
                    ...document.querySelectorAll(
                        'svg text'
                    )
                ]
                    .map(
                        element => {

                            const text =
                                (
                                    element.textContent
                                    ||
                                    ''
                                )
                                    .replace(
                                        /\s+/g,
                                        ' '
                                    )
                                    .trim();


                            const rect =
                                element
                                    .getBoundingClientRect();


                            return {
                                element,
                                text,
                                x:
                                    rect.left +
                                    rect.width / 2,
                                y:
                                    rect.top +
                                    rect.height / 2,
                                width:
                                    rect.width,
                                height:
                                    rect.height
                            };
                        }
                    )
                    .filter(
                        item =>
                            /^\d+$/.test(
                                item.text
                            )
                            &&
                            item.width > 0
                            &&
                            item.height > 0
                    )
                    .sort(
                        (a, b) =>
                            Math.hypot(
                                a.x - event.clientX,
                                a.y - event.clientY
                            )
                            -
                            Math.hypot(
                                b.x - event.clientX,
                                b.y - event.clientY
                            )
                    );


                const nearest =
                    candidates[0];


                if (
                    !nearest
                    ||
                    Math.hypot(
                        nearest.x - event.clientX,
                        nearest.y - event.clientY
                    ) > 45
                ) {
                    return null;
                }


                const rows = [
                    'I', 'II', 'III', 'IV', 'V',
                    'VI', 'VII', 'VIII', 'IX', 'X',
                    'XI', 'XII', 'XIII', 'XIV', 'XV',
                    'XVI', 'XVII', 'XVIII', 'XIX', 'XX'
                ]
                    .map(
                        row => ({
                            row,
                            y:
                                findRowY(
                                    row
                                )
                        })
                    )
                    .filter(
                        item =>
                            item.y !== null
                    )
                    .sort(
                        (a, b) =>
                            Math.abs(
                                a.y -
                                nearest.y
                            )
                            -
                            Math.abs(
                                b.y -
                                nearest.y
                            )
                    );


                if (
                    !rows.length
                    ||
                    Math.abs(
                        rows[0].y -
                        nearest.y
                    ) > 35
                ) {
                    return null;
                }


                return {
                    row:
                        rows[0].row,
                    seat:
                        Number(
                            nearest.text
                        )
                };
            },

            describePreference:
                preference =>
                    `${preference.row}${preference.seat}`,

            onChanged() {

                state.selectionFinished =
                    true;


                state.selectedKey =
                    null;


                positionOutlines();
            }

        });


    // ========================================================
    // OBSERVER
    // ========================================================

    let timer;

    const observer =
        new MutationObserver(
            () => {
                clearTimeout(timer);

                timer =
                    setTimeout(
                        update,
                        250
                    );
            }
        );

    observer.observe(
        document.body,
        {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: [
                'class',
                'style',
                'fill'
            ]
        }
    );


    // ========================================================
    // SCROLL / RESIZE
    // ========================================================

    window.addEventListener(
        'scroll',
        positionOutlines,
        {
            passive: true,
            capture: true
        }
    );

    window.addEventListener(
        'resize',
        positionOutlines,
        {
            passive: true
        }
    );


    // ========================================================
    // API
    // ========================================================

    exposeApi({

        version: SCRIPT_VERSION,

        cinema:
            'Instytut Kultury Miejskiej',

        targets() {
            return getPreferences().map(
                preference => ({
                    ...preference,
                    record:
                        findSeat(
                            preference.row,
                            preference.seat
                        )
                })
            );
        },

        status() {
            return getPreferences().map(
                preference => {

                    const record =
                        findSeat(
                            preference.row,
                            preference.seat
                        );

                    return {
                        ...preference,
                        found:
                            !!record?.textElement,
                        selected:
                            isSelected(record),
                        available:
                            isAvailable(record),
                        unavailable:
                            isUnavailable(record)
                    };
                }
            );
        },

        rehighlight:
            positionOutlines,

        retry() {

            state.selectionFinished = false;
            state.selectedKey = null;

            update();

            return true;
        }

    });


    // ========================================================
    // START
    // ========================================================

    setTimeout(update, 300);
    setTimeout(update, 1200);
    setTimeout(update, 2500);
    setTimeout(update, 5000);

    log(
        `${SCRIPT_VERSION} IKM uruchomiona.`
    );
}


// ============================================================
// ============================================================
//
// MUZEUM II WOJNY ŚWIATOWEJ
//
// Rząd 4 / miejsce 8
//
// Ważne:
// - najpierw auto-select na czystym SVG,
// - potem zewnętrzna ramka HTML,
// - bez reloadu,
// - bez modyfikowania SVG.
//
// ============================================================
// ============================================================

function initMuseum1939() {

    const DEBUG = true;
    const AUTO_SELECT = true;

    const DEFAULT_PREFERENCES = [
        {
            row: 4,
            seat: 8
        }
    ];

    const BOX_PREFIX =
        'cfs-museum-outline-';

    const INITIAL_SELECT_DELAY_MS = 700;
    const SELECT_CONFIRM_TIMEOUT_MS = 900;
    const SELECT_RETRY_DELAY_MS = 450;
    const MAX_SELECT_ATTEMPTS = 5;

    const state = {
        context: null,
        running: false,
        selectionFinished: false,
        selectedKey: null
    };


    function log(...args) {

        if (DEBUG) {
            console.log(
                '[Cinema Seats][Muzeum II WŚ]',
                ...args
            );
        }
    }




    function getPreferences() {

        return (
            resolveSeatPreferences(
                'museum1939',
                'main',
                DEFAULT_PREFERENCES
            )
            ||
            DEFAULT_PREFERENCES
        );
    }


    // ========================================================
    // WIDOCZNE WĘZŁY TEKSTOWE
    // ========================================================

    function visibleTexts(value) {

        const walker =
            document.createTreeWalker(
                document.body,
                NodeFilter.SHOW_TEXT
            );

        const result = [];
        let node;

        while ((node = walker.nextNode())) {

            if (
                (node.nodeValue || '')
                    .replace(/\s+/g, ' ')
                    .trim() !== String(value)
            ) {
                continue;
            }

            const range =
                document.createRange();

            range.selectNodeContents(
                node
            );

            const rect =
                range.getBoundingClientRect();

            if (
                rect.width > 0 &&
                rect.height > 0
            ) {
                result.push({
                    node,
                    x:
                        rect.left +
                        rect.width / 2,
                    y:
                        rect.top +
                        rect.height / 2
                });
            }
        }

        return result;
    }


    // ========================================================
    // POZIOM RZĘDU
    // ========================================================

    function findRowY(row) {

        const groups = [];

        for (
            const item
            of visibleTexts(row)
        ) {

            let group =
                groups.find(
                    candidate =>
                        Math.abs(
                            candidate.y -
                            item.y
                        ) < 5
                );

            if (!group) {

                group = {
                    y: item.y,
                    items: []
                };

                groups.push(group);
            }

            group.items.push(item);

            group.y =
                group.items.reduce(
                    (sum, current) =>
                        sum + current.y,
                    0
                )
                /
                group.items.length;
        }

        return groups
            .filter(
                group =>
                    group.items.length >= 2
            )
            .map(
                group => {

                    const xs =
                        group.items.map(
                            item => item.x
                        );

                    return {
                        ...group,
                        span:
                            Math.max(...xs) -
                            Math.min(...xs)
                    };
                }
            )
            .sort(
                (a, b) =>
                    b.span - a.span
            )[0]
            ?.y ?? null;
    }


    // ========================================================
    // MIEJSCE
    // ========================================================

    function findSeat(
        row,
        seatNumber
    ) {

        const rowY =
            findRowY(
                row
            );

        if (rowY === null) {
            return null;
        }

        const numbers =
            visibleTexts(
                seatNumber
            );

        numbers.sort(
            (a, b) =>
                Math.abs(
                    a.y - rowY
                )
                -
                Math.abs(
                    b.y - rowY
                )
        );

        const target =
            numbers[0];

        if (!target) {
            return null;
        }

        const textElement =
            target.node
                .parentElement;

        if (
            !textElement
            ||
            textElement.tagName
                ?.toLowerCase() !==
                'text'
        ) {
            return null;
        }

        return {
            row:
                Number(row),
            seat:
                Number(seatNumber),
            target,
            textElement
        };
    }


    function seatKey(
        preference
    ) {

        return (
            `${preference.row}:` +
            `${preference.seat}`
        );
    }


    function isSelected(
        record
    ) {

        return Boolean(
            record
                ?.textElement
                ?.classList
                .contains(
                    'ui-selected'
                )
        );
    }


    function isUnavailable(
        record
    ) {

        return Boolean(
            !record?.textElement
            ||
            record.textElement
                .classList
                .contains(
                    'z'
                )
        );
    }


    function isAvailable(
        record
    ) {

        if (!record?.textElement) {
            return false;
        }

        if (isSelected(record)) {
            return true;
        }

        return (
            record.textElement
                .classList
                .contains(
                    'w'
                )
            &&
            !isUnavailable(
                record
            )
        );
    }


    // ========================================================
    // KONTEKST
    // ========================================================

    function syncContext() {

        const context =
            location.href;

        if (
            state.context ===
            context
        ) {
            return;
        }

        state.context =
            context;

        state.running =
            false;

        state.selectionFinished =
            false;

        state.selectedKey =
            null;

        document
            .querySelectorAll(
                `[id^="${BOX_PREFIX}"]`
            )
            .forEach(
                element =>
                    element.remove()
            );

        log(
            'Nowy kontekst:',
            context
        );
    }


    // ========================================================
    // KLIK SVG
    // ========================================================

    function dispatchSeatClick(
        textElement
    ) {

        dispatchPageClick(
            textElement
        );
    }


    async function waitForSelection(
        preference,
        timeout =
            SELECT_CONFIRM_TIMEOUT_MS
    ) {

        const started =
            performance.now();

        while (
            performance.now() -
            started <
            timeout
        ) {

            const fresh =
                findSeat(
                    preference.row,
                    preference.seat
                );

            if (
                isSelected(
                    fresh
                )
            ) {
                return true;
            }

            await delay(50);
        }

        return false;
    }


    async function selectPreferenceWithRetry(
        preference
    ) {

        for (
            let attempt = 1;
            attempt <=
                MAX_SELECT_ATTEMPTS;
            attempt++
        ) {

            const record =
                findSeat(
                    preference.row,
                    preference.seat
                );

            if (!record?.textElement) {

                await delay(
                    SELECT_RETRY_DELAY_MS
                );

                continue;
            }

            if (isSelected(record)) {
                return true;
            }

            if (isUnavailable(record)) {
                return false;
            }

            if (!isAvailable(record)) {

                await delay(
                    SELECT_RETRY_DELAY_MS
                );

                continue;
            }

            log(
                `Auto-select R${preference.row}/M${preference.seat}, ` +
                `próba ${attempt}/${MAX_SELECT_ATTEMPTS}`
            );

            dispatchSeatClick(
                record.textElement
            );

            if (
                await waitForSelection(
                    preference
                )
            ) {
                return true;
            }

            await delay(
                SELECT_RETRY_DELAY_MS
            );
        }

        return false;
    }


    // ========================================================
    // AUTO-SELECT
    // ========================================================

    async function autoSelect() {

        if (
            !AUTO_SELECT
            ||
            state.selectionFinished
        ) {
            return false;
        }

        const preferences =
            getPreferences();

        for (
            const preference
            of preferences
        ) {

            const record =
                findSeat(
                    preference.row,
                    preference.seat
                );

            if (
                isSelected(
                    record
                )
            ) {

                state.selectedKey =
                    seatKey(
                        preference
                    );

                state.selectionFinished =
                    true;

                return true;
            }
        }

        await delay(
            INITIAL_SELECT_DELAY_MS
        );

        for (
            const preference
            of preferences
        ) {

            const record =
                findSeat(
                    preference.row,
                    preference.seat
                );

            if (!record?.textElement) {
                continue;
            }

            if (isUnavailable(record)) {
                continue;
            }

            if (
                await selectPreferenceWithRetry(
                    preference
                )
            ) {

                state.selectedKey =
                    seatKey(
                        preference
                    );

                state.selectionFinished =
                    true;

                log(
                    `✓ Zaznaczono R${preference.row}/M${preference.seat}`
                );

                return true;
            }

            // Tak jak w IKM: jeśli miejsce wygląda na dostępne,
            // ale klik technicznie nie został potwierdzony,
            // nie przeskakujemy od razu na fallback.
            if (isAvailable(record)) {
                return false;
            }
        }

        state.selectionFinished =
            true;

        return false;
    }


    // ========================================================
    // RAMKI HTML
    // ========================================================

    function ensureOutline(
        index
    ) {

        const id =
            BOX_PREFIX +
            index;

        let box =
            document.getElementById(
                id
            );

        if (box) {
            return box;
        }

        box =
            document.createElement(
                'div'
            );

        box.id =
            id;

        const primary =
            index === 0;

        Object.assign(
            box.style,
            {
                position: 'absolute',
                width: '34px',
                height: '34px',
                boxSizing: 'border-box',
                ...outlineTheme(primary),
                borderRadius: '5px',
                pointerEvents: 'none',
                zIndex:
                    String(
                        2147483647 -
                        index
                    ),
                display: 'none'
            }
        );

        document.body.appendChild(
            box
        );

        return box;
    }


    function positionOutlines() {

        const preferences =
            getPreferences();

        preferences.forEach(
            (
                preference,
                index
            ) => {

                const box =
                    ensureOutline(
                        index
                    );

                const record =
                    findSeat(
                        preference.row,
                        preference.seat
                    );

                if (!record?.target) {

                    box.style.display =
                        'none';

                    return;
                }

                box.style.display =
                    'block';

                box.style.left =
                    `${
                        record.target.x +
                        window.scrollX -
                        17
                    }px`;

                box.style.top =
                    `${
                        record.target.y +
                        window.scrollY -
                        17
                    }px`;
            }
        );

        document
            .querySelectorAll(
                `[id^="${BOX_PREFIX}"]`
            )
            .forEach(
                element => {

                    const index =
                        Number(
                            element.id.slice(
                                BOX_PREFIX.length
                            )
                        );

                    if (
                        index >=
                        preferences.length
                    ) {

                        element.style.display =
                            'none';
                    }
                }
            );
    }


    // ========================================================
    // UPDATE
    // ========================================================

    async function update() {

        syncContext();

        if (state.running) {
            return;
        }

        const preferences =
            getPreferences();

        const anySeat =
            preferences.some(
                preference =>
                    findSeat(
                        preference.row,
                        preference.seat
                    )
            );

        if (!anySeat) {

            document
                .querySelectorAll(
                    `[id^="${BOX_PREFIX}"]`
                )
                .forEach(
                    element =>
                        element.style.display =
                            'none'
                );

            return;
        }

        state.running =
            true;

        try {

            if (
                !state.selectionFinished
            ) {

                await autoSelect();
            }

            await new Promise(
                requestAnimationFrame
            );

            await new Promise(
                requestAnimationFrame
            );

            positionOutlines();
        }

        finally {

            state.running =
                false;
        }
    }


    const calibration =
        installUniversalSeatCalibration({

            getSiteKey:
                () => 'museum1939',

            detectRoom:
                () => 'main',

            pickPreference(
                event
            ) {

                const candidates = [
                    ...document.querySelectorAll(
                        'svg text'
                    )
                ]
                    .map(
                        element => {

                            const value =
                                (
                                    element.textContent
                                    ||
                                    ''
                                )
                                    .replace(
                                        /\s+/g,
                                        ' '
                                    )
                                    .trim();

                            const rect =
                                element
                                    .getBoundingClientRect();

                            return {
                                value,
                                x:
                                    rect.left +
                                    rect.width / 2,
                                y:
                                    rect.top +
                                    rect.height / 2,
                                width:
                                    rect.width,
                                height:
                                    rect.height
                            };
                        }
                    )
                    .filter(
                        item =>
                            /^\d+$/.test(
                                item.value
                            )
                            &&
                            item.width > 0
                            &&
                            item.height > 0
                    )
                    .sort(
                        (a, b) =>
                            Math.hypot(
                                a.x -
                                event.clientX,
                                a.y -
                                event.clientY
                            )
                            -
                            Math.hypot(
                                b.x -
                                event.clientX,
                                b.y -
                                event.clientY
                            )
                    );

                const nearest =
                    candidates[0];

                if (
                    !nearest
                    ||
                    Math.hypot(
                        nearest.x -
                        event.clientX,
                        nearest.y -
                        event.clientY
                    ) > 45
                ) {
                    return null;
                }

                const rows =
                    Array.from(
                        {
                            length: 30
                        },
                        (
                            _,
                            index
                        ) => {

                            const row =
                                index + 1;

                            return {
                                row,
                                y:
                                    findRowY(
                                        row
                                    )
                            };
                        }
                    )
                    .filter(
                        item =>
                            item.y !== null
                    )
                    .sort(
                        (a, b) =>
                            Math.abs(
                                a.y -
                                nearest.y
                            )
                            -
                            Math.abs(
                                b.y -
                                nearest.y
                            )
                    );

                if (
                    !rows.length
                    ||
                    Math.abs(
                        rows[0].y -
                        nearest.y
                    ) > 35
                ) {
                    return null;
                }

                return {
                    row:
                        rows[0].row,
                    seat:
                        Number(
                            nearest.value
                        )
                };
            },

            describePreference:
                preference =>
                    `R${preference.row}/M${preference.seat}`,

            onChanged() {

                state.selectionFinished =
                    true;

                state.selectedKey =
                    null;

                positionOutlines();
            }

        });


    // ========================================================
    // OBSERVER
    // ========================================================

    let timer;

    const observer =
        new MutationObserver(
            () => {

                clearTimeout(
                    timer
                );

                timer =
                    setTimeout(
                        update,
                        250
                    );
            }
        );

    observer.observe(
        document.body,
        {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: [
                'class',
                'style',
                'fill'
            ]
        }
    );


    window.addEventListener(
        'scroll',
        positionOutlines,
        {
            passive: true,
            capture: true
        }
    );

    window.addEventListener(
        'resize',
        positionOutlines,
        {
            passive: true
        }
    );


    exposeApi({

        version: SCRIPT_VERSION,

        cinema:
            'Muzeum II Wojny Światowej',

        targets() {

            return getPreferences()
                .map(
                    preference => ({
                        ...preference,
                        record:
                            findSeat(
                                preference.row,
                                preference.seat
                            )
                    })
                );
        },

        status() {

            return getPreferences()
                .map(
                    preference => {

                        const record =
                            findSeat(
                                preference.row,
                                preference.seat
                            );

                        return {
                            ...preference,
                            found:
                                !!record?.textElement,
                            selected:
                                isSelected(record),
                            available:
                                isAvailable(record),
                            unavailable:
                                isUnavailable(record)
                        };
                    }
                );
        },

        rehighlight:
            positionOutlines,

        retry() {

            state.selectionFinished =
                false;

            state.selectedKey =
                null;

            update();

            return true;
        }

    });


    setTimeout(update, 300);
    setTimeout(update, 1200);
    setTimeout(update, 2500);
    setTimeout(update, 5000);

    log(
        `${SCRIPT_VERSION} Muzeum II WŚ uruchomiona.`
    );
}



function initGCF() {

    const DEBUG =
        true;


    const AUTO_SELECT =
        true;


    /*
     * Po kliknięciu czekamy na:
     *
     * aria-pressed="true"
     *
     * To jest pewny mechanizm potwierdzenia
     * zaznaczenia odkryty w DOM GCF.
     */

    const SELECT_TIMEOUT_MS =
        1800;


    const SELECT_POLL_MS =
        100;


    // ========================================================
    // KONFIGURACJA SAL
    // ========================================================

    const ROOMS = [

        {
            name:
                'Sala Warszawa',

            aliases: [
                'Sala Warszawa'
            ],

            preferences: [

                {
                    row:
                        'V',

                    seat:
                        11
                },

                {
                    row:
                        'VI',

                    seat:
                        11
                }

            ]
        },


        {
            name:
                'Goplana',

            aliases: [
                'Sala Goplana',
                'Goplana'
            ],

            preferences: [

                {
                    row:
                        'V',

                    seat:
                        7
                },

                {
                    row:
                        'V',

                    seat:
                        6
                }

            ]
        },


        {
            name:
                'Morskie Oko',

            aliases: [
                'Sala Morskie Oko',
                'Morskie Oko'
            ],

            preferences: [

                {
                    row:
                        'IV',

                    seat:
                        4
                }

            ]
        }

    ];


    // ========================================================
    // STAN
    // ========================================================

    const state = {

        context:
            null,

        running:
            false,

        completed:
            false,

        selectedKey:
            null

    };


    // ========================================================
    // LOG
    // ========================================================

    function log(
        ...args
    ) {

        if (
            DEBUG
        ) {

            console.log(
                '[Cinema Seats][GCF]',
                ...args
            );
        }
    }


    // ========================================================
    // DELAY
    // ========================================================



    // ========================================================
    // NORMALIZACJA
    // ========================================================

    const normalize = compactText;


    // ========================================================
    // WYKRYCIE SALI
    // ========================================================

    function detectRoomConfig() {

        const text =
            normalize(
                document.body
                    ?.innerText
            )
            .toLowerCase();


        for (
            const room
            of ROOMS
        ) {

            const found =
                room.aliases.some(
                    alias =>
                        text.includes(
                            alias.toLowerCase()
                        )
                );


            if (
                found
            ) {

                return {
                    ...room,
                    preferences:
                        resolveSeatPreferences(
                            'gcf',
                            room.name,
                            room.preferences
                        )
                        ||
                        room.preferences
                };
            }
        }


        return null;
    }


    function detectRoom() {

        return (
            detectRoomConfig()
                ?.name
            ||
            null
        );
    }


    // ========================================================
    // FOTELE GCF
    // ========================================================

    function getSeatContainers() {

        return [

            ...document.querySelectorAll(
                '.grid-container'
            )

        ]
        .filter(
            container =>

                container.querySelector(
                    '.seat-row'
                )

                &&

                container.querySelector(
                    '.seat-column'
                )
        );
    }


    // ========================================================
    // RZĄD
    // ========================================================

    function readRow(
        container
    ) {

        return normalize(

            container
                .querySelector(
                    '.seat-row'
                )
                ?.textContent

        )
        .replace(
            /^Rząd\s*:\s*/i,
            ''
        )
        .replace(
            /,/g,
            ''
        )
        .trim()
        .toUpperCase();
    }


    // ========================================================
    // NUMER MIEJSCA
    // ========================================================

    function readSeatNumber(
        container
    ) {

        const match =
            normalize(

                container
                    .querySelector(
                        '.seat-column'
                    )
                    ?.textContent

            )
            .match(
                /(\d+)/
            );


        return match

            ? Number(
                match[1]
            )

            : null;
    }


    // ========================================================
    // ZNAJDŹ MIEJSCE
    // ========================================================

    function findSeat(
        row,
        seatNumber
    ) {

        const wantedRow =
            String(
                row
            )
            .toUpperCase();


        const wantedSeat =
            Number(
                seatNumber
            );


        const container =
            getSeatContainers()
                .find(
                    item =>

                        readRow(
                            item
                        ) ===
                            wantedRow

                        &&

                        readSeatNumber(
                            item
                        ) ===
                            wantedSeat
                );


        if (
            !container
        ) {

            return null;
        }


        /*
         * To już potwierdziliśmy ręcznie:
         *
         * grid-container znajduje się w prawdziwym
         * klikalnym BUTTONIE.
         */

        const button =

            container.closest(
                'button'
            )

            ||

            container
                .parentElement
                ?.closest(
                    'button'
                );


        const li =
            button
                ?.closest(
                    'li'
                )
            ||
            null;


        return {

            container,

            button,

            li,

            row:
                wantedRow,

            seat:
                wantedSeat

        };
    }


    // ========================================================
    // CZY ZAZNACZONE
    //
    // PEWNY MECHANIZM GCF:
    //
    // aria-pressed="true"
    // ========================================================

    function isSelected(
        record
    ) {

        return Boolean(

            record
                ?.button

            &&

            record.button
                .getAttribute(
                    'aria-pressed'
                ) ===
                    'true'

        );
    }


    // ========================================================
    // JEDNOZNACZNIE NIEDOSTĘPNE
    // ========================================================

    function isExplicitlyUnavailable(
        record
    ) {

        if (
            !record
                ?.button
        ) {

            return true;
        }


        const button =
            record.button;


        const li =
            record.li;


        if (
            button.disabled
        ) {

            return true;
        }


        if (
            button.getAttribute(
                'aria-disabled'
            ) ===
                'true'
        ) {

            return true;
        }


        const diagnostic = [

            button.className,

            li?.className,

            button.getAttribute(
                'title'
            ),

            button.getAttribute(
                'aria-label'
            ),

            button.getAttribute(
                'data-status'
            ),

            li?.getAttribute(
                'data-status'
            )

        ]
        .filter(
            Boolean
        )
        .join(
            ' '
        )
        .toLowerCase();


        return (
            /disabled|unavailable|occupied|taken|reserved|sold|blocked|zaj[eę]t|niedost[eę]pn/
                .test(
                    diagnostic
                )
        );
    }


    // ========================================================
    // KLUCZ MIEJSCA
    // ========================================================

    function seatKey(
        preference
    ) {

        return (
            `${preference.row}:${preference.seat}`
        );
    }


    // ========================================================
    // KONTEKST SEANSU
    // ========================================================

    function syncContext(
        room
    ) {

        const context =
            `${location.href}|${room.name}`;


        if (
            state.context ===
            context
        ) {

            return;
        }


        state.context =
            context;


        state.running =
            false;


        state.completed =
            false;


        state.selectedKey =
            null;


        log(
            'Nowy kontekst:',
            context
        );
    }



    // ========================================================
    // ========================================================
    //
    // GCF — WIZUALNE OBRYSY
    //
    // Mechanizm potwierdzony testem:
    //
    // widoczny tekst rzędu + widoczny numer miejsca
    // -> pozycja na ekranie
    //
    // ========================================================
    // ========================================================


    const overlayHost =
        document.createElement(
            'div'
        );


    overlayHost.id =
        'cfs-gcf-overlays';


    Object.assign(

        overlayHost.style,

        {

            position:
                'absolute',

            left:
                '0',

            top:
                '0',

            width:
                '0',

            height:
                '0',

            overflow:
                'visible',

            pointerEvents:
                'none'

        }

    );


    document.body
        .appendChild(
            overlayHost
        );


    // ========================================================
    // TWORZENIE OVERLAY
    // ========================================================

    function createOverlay(
        index
    ) {

        const overlay =
            document.createElement(
                'div'
            );


        overlay.dataset
            .cfsGcfOverlay =
                String(
                    index
                );


        Object.assign(

            overlay.style,

            {

                position:
                    'absolute',

                display:
                    'none',

                boxSizing:
                    'border-box',

                pointerEvents:
                    'none',

                zIndex:
                    String(
                        2147483646 -
                        index
                    ),

                borderRadius:
                    '5px'

            }

        );


        Object.assign(
            overlay.style,
            outlineTheme(
                index === 0
            )
        );


        overlayHost.appendChild(
            overlay
        );


        return overlay;
    }


    /*
     * Maksymalnie mamy obecnie:
     *
     * primary + fallback
     */

    const overlays = [

        createOverlay(
            0
        ),

        createOverlay(
            1
        )

    ];


    // ========================================================
    // WIDOCZNE WĘZŁY TEKSTOWE
    // ========================================================

    function visibleTexts(
        value
    ) {

        const walker =
            document.createTreeWalker(

                document.body,

                NodeFilter.SHOW_TEXT

            );


        const result =
            [];


        let node;


        while (
            (
                node =
                    walker.nextNode()
            )
        ) {

            if (
                normalize(
                    node.nodeValue
                ) !==
                String(
                    value
                )
            ) {

                continue;
            }


            const range =
                document.createRange();


            range.selectNodeContents(
                node
            );


            const rect =
                range
                    .getBoundingClientRect();


            /*
             * Hidden metadata GCF ma 0x0.
             * Zostają tylko faktycznie widoczne napisy.
             */

            if (
                rect.width <=
                    0

                ||

                rect.height <=
                    0
            ) {

                continue;
            }


            result.push({

                node,

                rect,

                x:
                    rect.left +
                    rect.width / 2,

                y:
                    rect.top +
                    rect.height / 2

            });
        }


        return result;
    }


    // ========================================================
    // MEDIANA
    // ========================================================

    function median(
        values
    ) {

        if (
            !values.length
        ) {

            return null;
        }


        const sorted =
            [
                ...values
            ]
            .sort(
                (
                    a,
                    b
                ) =>
                    a -
                    b
            );


        const middle =
            Math.floor(
                sorted.length /
                2
            );


        return (
            sorted.length %
                2

            ? sorted[
                middle
            ]

            : (
                sorted[
                    middle - 1
                ]
                +
                sorted[
                    middle
                ]
            )
            /
            2
        );
    }


    // ========================================================
    // POZYCJA GRAFICZNA MIEJSCA
    // ========================================================

    function findVisualSeatPosition(
        row,
        seatNumber
    ) {

        // ----------------------------------------------------
        // Y rzędu
        // ----------------------------------------------------

        const rowLabels =
            visibleTexts(
                String(
                    row
                )
            );


        if (
            !rowLabels.length
        ) {

            return null;
        }


        /*
         * W GCF numer rzędu jest po obu stronach.
         * Mediana Y daje środek rzędu.
         */

        const rowY =
            median(
                rowLabels.map(
                    item =>
                        item.y
                )
            );


        if (
            rowY ===
            null
        ) {

            return null;
        }


        // ----------------------------------------------------
        // Numer miejsca
        // ----------------------------------------------------

        const numbers =
            visibleTexts(
                String(
                    seatNumber
                )
            );


        if (
            !numbers.length
        ) {

            return null;
        }


        /*
         * Wybieramy numer miejsca położony
         * najbliżej pionowo danego rzędu.
         */

        numbers.sort(
            (
                a,
                b
            ) =>

                Math.abs(
                    a.y -
                    rowY
                )

                -

                Math.abs(
                    b.y -
                    rowY
                )
        );


        const target =
            numbers[
                0
            ];


        // ----------------------------------------------------
        // Automatyczne szacowanie wielkości fotela
        // ----------------------------------------------------

        const rowNumberNodes =
            [];


        for (
            let n = 1;
            n <= 30;
            n++
        ) {

            for (
                const item
                of visibleTexts(
                    String(
                        n
                    )
                )
            ) {

                if (
                    Math.abs(
                        item.y -
                        rowY
                    ) <=
                        12
                ) {

                    rowNumberNodes.push(
                        item
                    );
                }
            }
        }


        const xs =
            rowNumberNodes
                .map(
                    item =>
                        item.x
                )
                .sort(
                    (
                        a,
                        b
                    ) =>
                        a -
                        b
                );


        const gaps =
            [];


        for (
            let i = 1;
            i < xs.length;
            i++
        ) {

            const gap =
                xs[
                    i
                ]
                -
                xs[
                    i - 1
                ];


            if (
                gap >
                    20

                &&

                gap <
                    120
            ) {

                gaps.push(
                    gap
                );
            }
        }


        /*
         * Gdyby nie udało się policzyć odstępu,
         * 52 px odpowiada układowi, który właśnie
         * przetestowaliśmy.
         */

        const gap =
            median(
                gaps
            )
            ||
            52;


        const width =
            Math.max(

                48,

                Math.min(

                    78,

                    gap *
                    1.16

                )

            );


        const height =
            Math.max(

                44,

                Math.min(

                    70,

                    gap *
                    1.02

                )

            );


        return {

            x:
                target.x,

            y:
                target.y,

            width,

            height,

            rowY

        };
    }


    // ========================================================
    // UKRYJ OVERLAY
    // ========================================================

    function hideOverlay(
        overlay
    ) {

        overlay.style.display =
            'none';
    }


    // ========================================================
    // USTAW OVERLAY
    // ========================================================

    function positionOverlay(
        overlay,
        preference
    ) {

        const position =
            findVisualSeatPosition(

                preference.row,

                preference.seat

            );


        if (
            !position
        ) {

            hideOverlay(
                overlay
            );


            return false;
        }


        overlay.style.display =
            'block';


        /*
         * Overlay jest pozycjonowany w układzie dokumentu,
         * a nie względem viewportu. Dzięki temu podczas scrollowania
         * przesuwa się dokładnie razem z planem sali — bez opóźnienia.
         */

        overlay.style.left =
            `${
                position.x +
                window.scrollX -
                position.width / 2
            }px`;


        overlay.style.top =
            `${
                position.y +
                window.scrollY -
                position.height / 2
            }px`;


        overlay.style.width =
            `${
                position.width
            }px`;


        overlay.style.height =
            `${
                position.height
            }px`;


        return true;
    }


    // ========================================================
    // AKTUALIZUJ OBRYSY
    // ========================================================

    function updateOverlays(
        room
    ) {

        room.preferences
            .forEach(
                (
                    preference,
                    index
                ) => {

                    if (
                        !overlays[
                            index
                        ]
                    ) {

                        return;
                    }


                    positionOverlay(

                        overlays[
                            index
                        ],

                        preference

                    );
                }
            );


        /*
         * Sala Morskie Oko ma tylko jedno miejsce.
         * Chowamy wtedy overlay fallbacku.
         */

        for (
            let i =
                room.preferences.length;

            i <
                overlays.length;

            i++
        ) {

            hideOverlay(
                overlays[
                    i
                ]
            );
        }
    }


    // ========================================================
    // CZEKAJ NA aria-pressed=true
    // ========================================================

    async function waitUntilSelected(
        preference,
        timeoutMs =
            SELECT_TIMEOUT_MS
    ) {

        const started =
            performance.now();


        while (
            performance.now() -
            started <
            timeoutMs
        ) {

            const fresh =
                findSeat(

                    preference.row,

                    preference.seat

                );


            if (
                isSelected(
                    fresh
                )
            ) {

                return true;
            }


            await delay(
                SELECT_POLL_MS
            );
        }


        return false;
    }


    // ========================================================
    // PRÓBA WYBRANIA JEDNEGO MIEJSCA
    // ========================================================

    async function tryPreference(
        preference
    ) {

        const record =
            findSeat(

                preference.row,

                preference.seat

            );


        if (
            !record
                ?.button
        ) {

            return {

                status:
                    'missing',

                success:
                    false

            };
        }


        // ----------------------------------------------------
        // Już zaznaczone
        // ----------------------------------------------------

        if (
            isSelected(
                record
            )
        ) {

            return {

                status:
                    'already-selected',

                success:
                    true

            };
        }


        // ----------------------------------------------------
        // Jednoznacznie niedostępne
        // ----------------------------------------------------

        if (
            isExplicitlyUnavailable(
                record
            )
        ) {

            return {

                status:
                    'unavailable',

                success:
                    false

            };
        }


        // ----------------------------------------------------
        // Klik
        // ----------------------------------------------------

        log(
            `Klikam ${preference.row}/${preference.seat}`
        );


        record.button.click();


        /*
         * Najważniejsze:
         *
         * NIE przechodzimy od razu do fallbacku.
         *
         * Czekamy aż GCF potwierdzi:
         *
         * aria-pressed="true"
         */

        const selected =
            await waitUntilSelected(
                preference
            );


        return {

            status:
                selected

                    ? 'selected'

                    : 'not-selected',

            success:
                selected

        };
    }


    // ========================================================
    // AUTOSELECT
    // ========================================================

    async function autoSelect(
        room
    ) {

        if (
            !AUTO_SELECT

            ||

            state.running

            ||

            state.completed
        ) {

            return false;
        }


        state.running =
            true;


        try {

            // =================================================
            // BEZPIECZEŃSTWO
            //
            // Jeśli któreś nasze miejsce jest już zaznaczone,
            // NIE zaznaczamy drugiego.
            // =================================================

            for (
                const preference
                of room.preferences
            ) {

                const record =
                    findSeat(

                        preference.row,

                        preference.seat

                    );


                if (
                    isSelected(
                        record
                    )
                ) {

                    state.selectedKey =
                        seatKey(
                            preference
                        );


                    state.completed =
                        true;


                    log(
                        `Już zaznaczone: ${preference.row}/${preference.seat}`
                    );


                    return true;
                }
            }


            // =================================================
            // PRIORYTETY
            // =================================================

            for (
                const preference
                of room.preferences
            ) {

                const result =
                    await tryPreference(
                        preference
                    );


                log(

                    `${preference.row}/${preference.seat}:`,

                    result.status

                );


                /*
                 * Dopiero potwierdzone
                 * aria-pressed=true kończy wybór.
                 */

                if (
                    result.success
                ) {

                    state.selectedKey =
                        seatKey(
                            preference
                        );


                    state.completed =
                        true;


                    return true;
                }
            }


            state.completed =
                true;


            log(
                'Brak dostępnego preferowanego miejsca.'
            );


            return false;

        }

        finally {

            state.running =
                false;
        }
    }


    // ========================================================
    // UPDATE
    // ========================================================

    function update() {

        const room =
            detectRoomConfig();


        if (
            !room
        ) {

            overlays.forEach(
                hideOverlay
            );


            return;
        }


        syncContext(
            room
        );


        /*
         * Obwódki są niezależne
         * od zaznaczania.
         */

        updateOverlays(
            room
        );


        autoSelect(
            room
        );
    }


    // ========================================================
    // RETRY
    // ========================================================

    function retry() {

        state.running =
            false;


        state.completed =
            false;


        state.selectedKey =
            null;


        update();


        return true;
    }


    // ========================================================
    // REPOSITION
    // ========================================================

    function reposition() {

        const room =
            detectRoomConfig();


        if (
            room
        ) {

            updateOverlays(
                room
            );
        }
    }


    const calibration =
        installUniversalSeatCalibration({

            getSiteKey:
                () => 'gcf',

            detectRoom,

            pickPreference(
                event
            ) {

                const target =
                    event.target;


                if (
                    !(target instanceof Element)
                ) {
                    return null;
                }


                const container =
                    target.closest(
                        '.grid-container'
                    )
                    ||
                    target.closest(
                        'button'
                    )
                        ?.querySelector(
                            '.grid-container'
                        );


                if (!container) {
                    return null;
                }


                const row =
                    readRow(
                        container
                    );


                const seat =
                    readSeatNumber(
                        container
                    );


                if (
                    !row
                    ||
                    !Number.isFinite(
                        seat
                    )
                ) {
                    return null;
                }


                return {
                    row,
                    seat
                };
            },

            describePreference:
                preference =>
                    `${preference.row}${preference.seat}`,

            onChanged() {

                state.completed =
                    true;


                state.selectedKey =
                    null;


                update();
            }

        });


    // ========================================================
    // OBSERVER
    // ========================================================

    let timer;


    const observer =
        new MutationObserver(
            () => {

                clearTimeout(
                    timer
                );


                timer =
                    setTimeout(
                        update,
                        200
                    );
            }
        );


    observer.observe(
        document.body,
        {

            childList:
                true,

            subtree:
                true,

            attributes:
                true,

            attributeFilter: [

                'aria-pressed',

                'disabled',

                'aria-disabled'

            ]

        }
    );


    // ========================================================
    // RESIZE
    // ========================================================

    /*
     * Nie aktualizujemy obrysów przy scrollu. Są absolutnie
     * przypięte do dokumentu i przewijają się natywnie razem z salą.
     * Przeliczenie jest potrzebne dopiero po zmianie układu strony.
     */

    window.addEventListener(

        'resize',

        reposition,

        {
            passive:
                true
        }

    );


    // ========================================================
    // API GCF
    // ========================================================

    exposeApi({

        version: SCRIPT_VERSION,

        cinema:
            'Gdyńskie Centrum Filmowe',

        detectRoom,

        rehighlight:
            update,

        retry,

        status() {

            const room =
                detectRoomConfig();


            if (
                !room
            ) {

                return null;
            }


            return {

                room:
                    room.name,

                preferences:
                    room.preferences
                        .map(
                            preference => {

                                const record =
                                    findSeat(

                                        preference.row,

                                        preference.seat

                                    );


                                return {

                                    ...preference,

                                    found:
                                        !!record
                                            ?.button,

                                    selected:
                                        isSelected(
                                            record
                                        ),

                                    unavailable:
                                        isExplicitlyUnavailable(
                                            record
                                        )

                                };
                            }
                        )

            };
        }

    });


    // ========================================================
    // START GCF
    // ========================================================

    setTimeout(
        update,
        200
    );


    setTimeout(
        update,
        500
    );


    setTimeout(
        update,
        900
    );


    setTimeout(
        update,
        1500
    );


    setTimeout(
        update,
        2500
    );


    log(
        `${SCRIPT_VERSION} GCF uruchomiona.`
    );
}



// ============================================================
// ============================================================
//
// SPEKTRUM
//
// Sala Duża
// Rząd 3 / miejsce 6
//
// ============================================================
// ============================================================

function initSpektrum() {

    const DEBUG =
        true;


    const AUTO_SELECT =
        true;


    const AUTO_SELECT_DELAY_MS =
        0;


    const CONFIG = {

        'Sala Duża': [
            {
                row:
                    3,

                seat:
                    6
            }
        ]

    };


    function getPreferences(
        roomName
    ) {

        return resolveSeatPreferences(
            'spektrum',
            roomName,
            CONFIG[roomName] || null
        );
    }


    const SELECTOR =
        '[id^="location_preview_"] svg path';


    const FAVOURITE_CLASS =
        'cfs-spektrum-favourite';


    const FALLBACK_CLASS =
        'cfs-spektrum-fallback';


    const STYLE_ID =
        'cfs-spektrum-style';


    const state = {

        context:
            null,

        attempted:
            new Set(),

        addToCartCleanup:
            null

    };


    function log(
        ...args
    ) {

        if (
            DEBUG
        ) {

            console.log(
                '[Cinema Seats][Spektrum]',
                ...args
            );
        }
    }


    // ========================================================
    // STYLE
    // ========================================================

    function ensureStyle() {

        if (
            document.getElementById(
                STYLE_ID
            )
        ) {

            return;
        }


        const style =
            document.createElement(
                'style'
            );


        style.id =
            STYLE_ID;


        style.textContent = `

            .${FAVOURITE_CLASS} {

                stroke:
                    #00ff00
                    !important;

                stroke-width:
                    7px
                    !important;

                stroke-linejoin:
                    round
                    !important;
            }


            .${FALLBACK_CLASS} {

                stroke:
                    #00a8ff
                    !important;

                stroke-width:
                    6px
                    !important;

                stroke-dasharray:
                    7 5
                    !important;

                stroke-linejoin:
                    round
                    !important;
            }

        `;


        document.head.appendChild(
            style
        );
    }


    // ========================================================
    // DETEKCJA SALI
    // ========================================================

    function detectRoom() {

        const text =
            document.body
                ?.innerText
            ||
            '';


        for (
            const roomName
            of Object.keys(
                CONFIG
            )
        ) {

            if (
                text.includes(
                    roomName
                )
            ) {

                return roomName;
            }
        }


        return null;
    }


    // ========================================================
    // SVG FOTELE
    // ========================================================

    function getSeatPaths() {

        return [

            ...document.querySelectorAll(
                SELECTOR
            )

        ]
        .map(
            path => {

                const rect =
                    path
                        .getBoundingClientRect();


                return {

                    path,

                    x:
                        rect.left +
                        rect.width / 2,

                    y:
                        rect.top +
                        rect.height / 2,

                    width:
                        rect.width,

                    height:
                        rect.height

                };
            }
        )
        .filter(
            item =>

                item.width >=
                    25

                &&

                item.width <=
                    60

                &&

                item.height >=
                    25

                &&

                item.height <=
                    60
        );
    }


    // ========================================================
    // RZĘDY
    // ========================================================

    function buildRows() {

        const seats =
            getSeatPaths();


        if (
            !seats.length
        ) {

            return [];
        }


        seats.sort(
            (
                a,
                b
            ) =>
                a.y -
                b.y
        );


        const rows =
            [];


        const tolerance =
            15;


        for (
            const seat
            of seats
        ) {

            let row =
                rows.find(
                    candidate =>
                        Math.abs(
                            candidate.y -
                            seat.y
                        ) <=
                        tolerance
                );


            if (
                !row
            ) {

                row = {

                    y:
                        seat.y,

                    seats:
                        []

                };


                rows.push(
                    row
                );
            }


            row.seats.push(
                seat
            );


            row.y =

                row.seats.reduce(
                    (
                        sum,
                        item
                    ) =>
                        sum +
                        item.y,
                    0
                )

                /

                row.seats.length;
        }


        rows.sort(
            (
                a,
                b
            ) =>
                a.y -
                b.y
        );


        /*
         * Spektrum:
         * miejsce 1 po prawej.
         */

        for (
            const row
            of rows
        ) {

            row.seats.sort(
                (
                    a,
                    b
                ) =>
                    b.x -
                    a.x
            );
        }


        return rows;
    }


    // ========================================================
    // TARGET
    // ========================================================

    function findSeatPreference(
        preference,
        rows = null
    ) {

        if (!preference) {
            return null;
        }


        const map =
            rows
            ||
            buildRows();


        const target =
            map[
                Number(
                    preference.row
                ) - 1
            ]
            ?.seats[
                Number(
                    preference.seat
                ) - 1
            ];


        if (!target) {
            return null;
        }


        return {
            ...target,
            row:
                Number(
                    preference.row
                ),
            seat:
                Number(
                    preference.seat
                ),
            allSeats:
                map.flatMap(
                    row =>
                        row.seats
                )
        };
    }


    function findConfiguredSeat(
        roomName,
        index = 0
    ) {

        const preferences =
            getPreferences(
                roomName
            );


        if (
            !preferences
            ||
            !preferences[index]
        ) {
            return null;
        }


        return findSeatPreference(
            preferences[index]
        );
    }


    // ========================================================
    // KOLOR
    // ========================================================

    function getFill(
        path
    ) {

        if (
            !path
        ) {

            return '';
        }


        return (

            window
                .getComputedStyle(
                    path
                )
                .fill

            ||

            path.getAttribute(
                'fill'
            )

            ||

            ''

        )
        .trim()
        .toLowerCase();
    }


    // ========================================================
    // DOMINUJĄCY KOLOR
    // ========================================================

    function getDominantFill(
        seats
    ) {

        const counts =
            new Map();


        for (
            const seat
            of seats
        ) {

            const fill =
                getFill(
                    seat.path
                );


            if (
                !fill

                ||

                fill ===
                    'none'

                ||

                fill ===
                    'transparent'

                ||

                fill ===
                    'rgba(0, 0, 0, 0)'
            ) {

                continue;
            }


            counts.set(

                fill,

                (
                    counts.get(
                        fill
                    )
                    ||
                    0
                )
                +
                1

            );
        }


        let bestFill =
            '';


        let bestCount =
            -1;


        for (
            const [
                fill,
                count
            ]
            of counts
        ) {

            if (
                count >
                bestCount
            ) {

                bestFill =
                    fill;


                bestCount =
                    count;
            }
        }


        return bestFill;
    }


    // ========================================================
    // DOSTĘPNOŚĆ
    // ========================================================

    function isNormalAvailableSeat(
        target
    ) {

        const targetFill =
            getFill(
                target.path
            );


        const dominantFill =
            getDominantFill(
                target.allSeats
            );


        return Boolean(

            targetFill

            &&

            dominantFill

            &&

            targetFill ===
                dominantFill

        );
    }


    // ========================================================
    // KONTEKST
    // ========================================================

    function syncContext(
        roomName
    ) {

        const preferences =
            getPreferences(
                roomName
            )
            ||
            [];


        const preferenceKey =
            preferences
                .map(
                    preference =>
                        `R${preference.row}M${preference.seat}`
                )
                .join('>');


        const context =
            `${location.href}|` +
            `${roomName}|` +
            preferenceKey;


        if (
            state.context !==
            context
        ) {

            state.context =
                context;


            state.attempted
                .clear();


            if (
                state.addToCartCleanup
            ) {

                state.addToCartCleanup();

                state.addToCartCleanup =
                    null;
            }


            log(
                'Nowy kontekst:',
                context
            );
        }
    }


    // ========================================================
    // SVG CLICK
    // ========================================================

    function dispatchSeatClick(
        path
    ) {

        dispatchPageClick(
            path
        );
    }


    async function waitUntilSeatStable(
        preference,
        timeout = 4500
    ) {

        const start =
            performance.now();


        let previous =
            null;


        let stableSince =
            null;


        while (
            performance.now() -
            start <
            timeout
        ) {

            const fresh =
                findSeatPreference(
                    preference
                );


            if (
                !fresh
                ||
                !isNormalAvailableSeat(
                    fresh
                )
            ) {

                previous =
                    null;

                stableSince =
                    null;


                await new Promise(
                    resolve =>
                        requestAnimationFrame(
                            resolve
                        )
                );


                continue;
            }


            const rect =
                fresh.path
                    .getBoundingClientRect();


            const current = {
                left:
                    rect.left,
                top:
                    rect.top,
                width:
                    rect.width,
                height:
                    rect.height
            };


            if (previous) {

                const movement =
                    Math.abs(
                        current.left -
                        previous.left
                    )
                    +
                    Math.abs(
                        current.top -
                        previous.top
                    )
                    +
                    Math.abs(
                        current.width -
                        previous.width
                    )
                    +
                    Math.abs(
                        current.height -
                        previous.height
                    );


                if (
                    movement <
                    0.35
                ) {

                    if (
                        stableSince ===
                        null
                    ) {

                        stableSince =
                            performance.now();
                    }


                    if (
                        performance.now() -
                        stableSince >=
                        80
                    ) {

                        return fresh;
                    }
                }

                else {

                    stableSince =
                        null;
                }
            }


            previous =
                current;


            await new Promise(
                resolve =>
                    requestAnimationFrame(
                        resolve
                    )
            );
        }


        return null;
    }


    // ========================================================
    // "DODAJ DO KOSZYKA" — SWEETALERT2
    // ========================================================

    const normalize = lowerText;


    function findAddToCart() {

        /*
         * Spektrum pokazuje SweetAlert2.
         * Najpierw korzystamy z jego pewnego selektora,
         * ale zawsze weryfikujemy tekst przycisku.
         */

        const directButton =
            document.querySelector(
                '.swal2-confirm'
            );


        if (
            directButton
            &&
            (
                normalize(
                    directButton.textContent
                ) ===
                    'dodaj do koszyka!'
                ||
                normalize(
                    directButton.textContent
                ) ===
                    'dodaj do koszyka'
            )
        ) {

            const rect =
                directButton
                    .getBoundingClientRect();


            if (
                rect.width > 0
                &&
                rect.height > 0
            ) {

                return {

                    clickable:
                        directButton,

                    rect

                };
            }
        }


        /*
         * Fallback zgodny z testem konsolowym,
         * gdyby klasa SweetAlert2 kiedyś się zmieniła.
         */

        const walker =
            document.createTreeWalker(
                document.body,
                NodeFilter.SHOW_TEXT
            );


        let node;


        while (
            (
                node =
                    walker.nextNode()
            )
        ) {

            const text =
                normalize(
                    node.nodeValue
                );


            if (
                text !==
                    'dodaj do koszyka!'
                &&
                text !==
                    'dodaj do koszyka'
            ) {

                continue;
            }


            const range =
                document.createRange();


            range.selectNodeContents(
                node
            );


            const rect =
                range
                    .getBoundingClientRect();


            if (
                rect.width <= 0
                ||
                rect.height <= 0
            ) {

                continue;
            }


            const parent =
                node.parentElement;


            let clickable =
                parent?.closest(
                    'button, a, [role="button"], [onclick], input'
                );


            if (
                !clickable
            ) {

                const hit =
                    document.elementFromPoint(
                        rect.left +
                            rect.width / 2,

                        rect.top +
                            rect.height / 2
                    );


                clickable =
                    hit?.closest(
                        'button, a, [role="button"], [onclick], input'
                    )
                    ||
                    hit;
            }


            clickable ||=
                parent;


            return {

                clickable,

                rect

            };
        }


        return null;
    }


    function dispatchGenericClick(
        element
    ) {

        if (
            !element
        ) {

            return false;
        }


        const rect =
            element
                .getBoundingClientRect();


        const options = {

            bubbles:
                true,

            cancelable:
                true,

            view:
                window,

            clientX:
                rect.left +
                rect.width / 2,

            clientY:
                rect.top +
                rect.height / 2

        };


        for (
            const type
            of [
                'mousedown',
                'mouseup',
                'click'
            ]
        ) {

            element.dispatchEvent(
                new MouseEvent(
                    type,
                    options
                )
            );
        }


        return true;
    }


    function clickAddToCart(
        result
    ) {

        if (
            !result
            ||
            !result.clickable
        ) {

            return false;
        }


        try {

            result.clickable.click();

            return true;
        }

        catch (
            error
        ) {

            log(
                'Natywny click() "Dodaj do koszyka" nie zadziałał; fallback.',
                error
            );


            return dispatchGenericClick(
                result.clickable
            );
        }
    }


    function armAddToCartAutoClick(
        timeout = 3000
    ) {

        if (
            state.addToCartCleanup
        ) {

            state.addToCartCleanup();

            state.addToCartCleanup =
                null;
        }


        let finished =
            false;


        let timeoutId =
            null;


        let observer =
            null;


        function cleanup() {

            if (
                observer
            ) {

                observer.disconnect();
            }


            if (
                timeoutId !== null
            ) {

                clearTimeout(
                    timeoutId
                );
            }


            if (
                state.addToCartCleanup ===
                cleanup
            ) {

                state.addToCartCleanup =
                    null;
            }
        }


        function tryClick() {

            if (
                finished
            ) {

                return true;
            }


            const result =
                findAddToCart();


            if (
                !result
            ) {

                return false;
            }


            finished =
                true;


            cleanup();


            const clicked =
                clickAddToCart(
                    result
                );


            if (
                clicked
            ) {

                log(
                    'Kliknięto "Dodaj do koszyka!" bez sztucznego opóźnienia.'
                );
            }


            return clicked;
        }


        observer =
            new MutationObserver(
                () => {

                    tryClick();
                }
            );


        observer.observe(
            document.body,
            {

                childList:
                    true,

                subtree:
                    true

            }
        );


        state.addToCartCleanup =
            cleanup;


        /*
         * Jeżeli popup był już w DOM w chwili uzbrojenia.
         */

        if (
            tryClick()
        ) {

            return;
        }


        timeoutId =
            setTimeout(
                () => {

                    if (
                        finished
                    ) {

                        return;
                    }


                    cleanup();


                    log(
                        'Nie pojawiło się okno "Dodaj do koszyka" w limicie czasu.'
                    );

                },
                timeout
            );
    }


    // ========================================================
    // AUTOSELECT
    // ========================================================

    function maybeAutoSelect(
        roomName,
        target
    ) {

        if (
            !AUTO_SELECT
        ) {

            return;
        }


        const key =

            `${roomName}:` +

            `R${target.row}:` +

            `M${target.seat}`;


        if (
            state.attempted
                .has(
                    key
                )
        ) {

            return;
        }


        if (
            !isNormalAvailableSeat(
                target
            )
        ) {

            return;
        }


        state.attempted
            .add(
                key
            );


        setTimeout(
            async () => {

                /*
                 * Spektrum przez około 2 s animuje/zbliża mapę.
                 * Nie czekamy sztywno 2 s — klikamy natychmiast,
                 * gdy pozycja R3/M6 rzeczywiście się ustabilizuje.
                 */

                const fresh =
                    await waitUntilSeatStable(
                        {
                            row:
                                target.row,
                            seat:
                                target.seat
                        }
                    );


                if (
                    !fresh
                ) {

                    log(
                        'Fotel nie ustabilizował się w limicie czasu.'
                    );

                    return;
                }


                armAddToCartAutoClick();


                dispatchSeatClick(
                    fresh.path
                );

            },
            AUTO_SELECT_DELAY_MS
        );
    }


    // ========================================================
    // UPDATE
    // ========================================================

    function update() {

        const roomName =
            detectRoom();


        if (!roomName) {
            return;
        }


        const preferences =
            getPreferences(
                roomName
            );


        if (
            !preferences
            ||
            !preferences.length
        ) {
            return;
        }


        const rows =
            buildRows();


        const targets =
            preferences
                .map(
                    preference =>
                        findSeatPreference(
                            preference,
                            rows
                        )
                )
                .filter(
                    Boolean
                );


        if (!targets.length) {
            return;
        }


        syncContext(
            roomName
        );


        document
            .querySelectorAll(
                `.${FAVOURITE_CLASS}, .${FALLBACK_CLASS}`
            )
            .forEach(
                element => {

                    element.classList
                        .remove(
                            FAVOURITE_CLASS,
                            FALLBACK_CLASS
                        );
                }
            );


        targets.forEach(
            (
                target,
                index
            ) => {

                target.path.classList
                    .add(
                        index === 0
                            ? FAVOURITE_CLASS
                            : FALLBACK_CLASS
                    );
            }
        );


        const targetToSelect =
            targets.find(
                target =>
                    isNormalAvailableSeat(
                        target
                    )
            );


        if (
            targetToSelect
        ) {

            maybeAutoSelect(
                roomName,
                targetToSelect
            );
        }
    }


    const calibration =
        installUniversalSeatCalibration({

            getSiteKey:
                () => 'spektrum',

            detectRoom,

            pickPreference(
                event
            ) {

                const rows =
                    buildRows();


                let best =
                    null;


                rows.forEach(
                    (
                        row,
                        rowIndex
                    ) => {

                        row.seats.forEach(
                            (
                                seat,
                                seatIndex
                            ) => {

                                const distance =
                                    Math.hypot(
                                        seat.x -
                                        event.clientX,
                                        seat.y -
                                        event.clientY
                                    );


                                if (
                                    !best
                                    ||
                                    distance <
                                    best.distance
                                ) {

                                    best = {
                                        distance,
                                        row:
                                            rowIndex + 1,
                                        seat:
                                            seatIndex + 1
                                    };
                                }
                            }
                        );
                    }
                );


                if (
                    !best
                    ||
                    best.distance >
                    50
                ) {
                    return null;
                }


                return {
                    row:
                        best.row,
                    seat:
                        best.seat
                };
            },

            describePreference:
                preference =>
                    `R${preference.row}/M${preference.seat}`,

            onChanged() {

                const roomName =
                    detectRoom();


                if (!roomName) {
                    return;
                }


                // Po kalibracji tylko odświeżamy obrysy.
                // Nie dodajemy od razu nowego miejsca do koszyka
                // na bieżącym seansie.
                syncContext(
                    roomName
                );


                const preferences =
                    getPreferences(
                        roomName
                    )
                    ||
                    [];


                for (
                    const preference
                    of preferences
                ) {

                    state.attempted
                        .add(
                            `${roomName}:` +
                            `R${preference.row}:` +
                            `M${preference.seat}`
                        );
                }


                update();
            }

        });


    // ========================================================
    // START
    // ========================================================

    ensureStyle();


    let timer;


    const observer =
        new MutationObserver(
            () => {

                clearTimeout(
                    timer
                );


                timer =
                    setTimeout(
                        update,
                        250
                    );
            }
        );


    observer.observe(
        document.body,
        {

            childList:
                true,

            subtree:
                true,

            attributes:
                true,

            attributeFilter: [

                'fill',

                'style'

            ]

        }
    );


    exposeApi({

        version: SCRIPT_VERSION,

        cinema:
            'Kino Spektrum',

        detectRoom,

        rehighlight:
            update,

        target() {

            const roomName =
                detectRoom();


            return roomName

                ? findConfiguredSeat(
                    roomName
                )

                : null;
        }

    });


    setTimeout(
        update,
        0
    );


    setTimeout(
        update,
        1000
    );


    setTimeout(
        update,
        2000
    );


    setTimeout(
        update,
        3500
    );


    log(
        `${SCRIPT_VERSION} Spektrum uruchomiona.`
    );
}



// ============================================================
// ============================================================
//
// MULTIKINO
//
// Gdańsk + Wrocław Pasaż Grunwaldzki
// Stabilna logika v7.3+ rozszerzona o profile kina
//
// ============================================================
// ============================================================

function initMultikino() {

    const DEBUG =
        true;


    const AUTO_SELECT_PREFERRED =
        true;


    const AUTO_SELECT_DELAY_MS =
        350;


    // ========================================================
    // PROFIL KINA
    // ========================================================

    const pageContext =
        (
            document.body
                ?.innerText
            ||
            ''
        )
        .replace(
            /\s+/g,
            ' '
        )
        .trim()
        .toLowerCase();


    const IS_WROCLAW_PASAZ =
        pageContext.includes(
            'wrocław pasaż grunwaldzki'
        )
        ||
        pageContext.includes(
            'wroclaw pasaz grunwaldzki'
        );


    const CINEMA_PROFILE =
        IS_WROCLAW_PASAZ
            ? 'wroclaw-pasaz-grunwaldzki'
            : 'gdansk';


    const STORAGE_PREFIX =
        IS_WROCLAW_PASAZ
            ? 'cinemaSeats.multikino.wroclaw.pasazGrunwaldzki'
            : 'cinemaSeats.multikino.gdansk';


    const LEGACY_KEY =
        IS_WROCLAW_PASAZ
            ? null
            : 'cinemaFavouriteSeats_multikinoGdansk';


    const AUTO_SELECT_TYPE =
        IS_WROCLAW_PASAZ
            ? 'regular'
            : 'vip';


    const ROOM_NUMBERS =
        Array.from(
            {
                length:
                    IS_WROCLAW_PASAZ
                        ? 11
                        : 10
            },
            (
                _,
                i
            ) =>
                String(
                    i + 1
                )
        );


    const TYPES = [

        'vip',

        'regular'

    ];


    // ========================================================
    // DEFAULTY
    // ========================================================

    const GDANSK_DEFAULTS = {

        '2': {

            vip:
                'seat-19-9-16',

            regular:
                'seat-18-10-17'

        },


        '3': {

            vip:
                'seat-14-4-17',

            regular:
                'seat-16-3-15'

        },


        '5': {

            vip:
                'seat-12-4-10',

            regular:
                'seat-12-2-10'

        },


        '7': {

            vip:
                'seat-8-4-14',

            regular:
                'seat-11-6-11'

        }

    };


    const WROCLAW_PASAZ_DEFAULTS = {

        '1': {
            regular: 'seat-10-3-6'
        },

        '2': {
            regular: 'seat-22-8-7'
        },

        '3': {
            regular: 'seat-24-11-8'
        },

        '4': {
            regular: 'seat-12-3-6'
        },

        '5': {
            regular: 'seat-22-5-2'
        },

        '6': {
            regular: 'seat-22-8-7'
        },

        '7': {
            regular: 'seat-17-5-7'
        },

        '8': {
            regular: 'seat-14-3-4'
        },

        '9': {
            regular: 'seat-27-12-11'
        },

        '10': {
            regular: 'seat-11-4-12'
        },

        '11': {
            regular: 'seat-14-3-2'
        }

    };


    const DEFAULTS =
        IS_WROCLAW_PASAZ
            ? WROCLAW_PASAZ_DEFAULTS
            : GDANSK_DEFAULTS;


    console.log(
        '[Cinema Seats][Multikino] Profil:',
        CINEMA_PROFILE
    );


    // ========================================================
    // SELECTORY
    // ========================================================

    const SELECTORS = {

        roomText:
            'h1,h2,h3,h4,h5,h6,div,span,p',

        seat:
            'button.seats__seat',

        seatImage:
            'img[data-test="seat-icon-image"]'

    };


    const CLASSES = {

        vip:
            'cfs-seat-vip',

        regular:
            'cfs-seat-regular',

        unavailable:
            'cfs-seat-unavailable',

        calibrationVip:
            'cfs-calibration-vip',

        calibrationRegular:
            'cfs-calibration-regular',

        calibrationMode:
            'cfs-calibration-mode'

    };


    const ALL_HIGHLIGHT_CLASSES = [

        CLASSES.vip,

        CLASSES.regular,

        CLASSES.unavailable,

        CLASSES.calibrationVip,

        CLASSES.calibrationRegular

    ];


    // ========================================================
    // LOG
    // ========================================================

    function log(
        ...args
    ) {

        if (
            DEBUG
        ) {

            console.log(
                '[Cinema Seats]',
                ...args
            );
        }
    }


    function warn(
        ...args
    ) {

        console.warn(
            '[Cinema Seats]',
            ...args
        );
    }


    function fail(
        ...args
    ) {

        console.error(
            '[Cinema Seats]',
            ...args
        );
    }


    // ========================================================
    // STORAGE
    // ========================================================

    function seatStorageKey(
        room,
        type
    ) {

        return (
            `${STORAGE_PREFIX}.room.${room}.${type}`
        );
    }


    function getLegacyData() {

        if (
            !LEGACY_KEY
        ) {

            return {};
        }


        try {

            const raw =
                GM_getValue(
                    LEGACY_KEY,
                    {}
                );


            if (
                raw

                &&

                typeof raw ===
                    'object'
            ) {

                return raw;
            }


            if (
                typeof raw ===
                    'string'

                &&

                raw.trim()
            ) {

                const parsed =
                    JSON.parse(
                        raw
                    );


                if (
                    parsed

                    &&

                    typeof parsed ===
                        'object'
                ) {

                    return parsed;
                }
            }

        }

        catch (
            error
        ) {

            warn(
                'Nie udało się odczytać starej pamięci:',
                error
            );
        }


        return {};
    }


    const LEGACY_DATA =
        getLegacyData();


    function getDirectSavedSeat(
        room,
        type
    ) {

        try {

            return GM_getValue(

                seatStorageKey(
                    room,
                    type
                ),

                null

            );

        }

        catch (
            error
        ) {

            warn(

                'Błąd odczytu pamięci:',

                room,

                type,

                error

            );


            return null;
        }
    }


    function getSavedSeat(
        room,
        type
    ) {

        const key =
            seatStorageKey(
                room,
                type
            );


        try {

            const direct =
                GM_getValue(
                    key,
                    null
                );


            if (
                direct
            ) {

                return direct;
            }

        }

        catch (
            error
        ) {

            warn(
                'Błąd odczytu:',
                key,
                error
            );
        }


        const legacy =

            LEGACY_DATA
                ?.[room]
                ?.[type];


        if (
            legacy
        ) {

            try {

                GM_setValue(
                    key,
                    legacy
                );

            }

            catch (
                error
            ) {

                warn(
                    'Błąd migracji:',
                    error
                );
            }


            return legacy;
        }


        return (

            DEFAULTS
                ?.[room]
                ?.[type]

            ||

            null

        );
    }


    function getSavedSeatSource(
        room,
        type
    ) {

        if (
            getDirectSavedSeat(
                room,
                type
            )
        ) {

            return 'kalibracja';
        }


        if (
            LEGACY_DATA
                ?.[room]
                ?.[type]
        ) {

            return 'legacy';
        }


        if (
            DEFAULTS
                ?.[room]
                ?.[type]
        ) {

            return 'default';
        }


        return 'brak';
    }


    function saveSeat(
        room,
        type,
        dataTest
    ) {

        const key =
            seatStorageKey(
                room,
                type
            );


        GM_setValue(
            key,
            dataTest
        );


        const verification =
            GM_getValue(
                key,
                null
            );


        if (
            verification !==
            dataTest
        ) {

            throw new Error(
                `Nie udało się zapisać ${key}`
            );
        }


        return true;
    }


    // ========================================================
    // STYLE
    // ========================================================

    const style =
        document.createElement(
            'style'
        );


    style.textContent = `

        .${CLASSES.vip} {

            outline:
                5px solid #ff9500
                !important;

            outline-offset:
                4px
                !important;

            box-shadow:
                0 0 0 2px white,
                0 0 0 7px #ff9500,
                0 0 18px rgba(255,149,0,.95)
                !important;

            position:
                relative
                !important;

            z-index:
                999999
                !important;
        }


        .${CLASSES.regular} {

            outline:
                4px dashed #00a8ff
                !important;

            outline-offset:
                4px
                !important;

            box-shadow:
                0 0 0 2px white,
                0 0 12px rgba(0,168,255,.85)
                !important;

            position:
                relative
                !important;

            z-index:
                999998
                !important;
        }


        .${CLASSES.unavailable} {

            outline:
                4px dashed #e53935
                !important;

            outline-offset:
                3px
                !important;

            position:
                relative
                !important;

            z-index:
                999997
                !important;
        }


        .${CLASSES.calibrationVip} {

            outline:
                6px solid #ff9500
                !important;

            outline-offset:
                4px
                !important;

            box-shadow:
                0 0 20px rgba(255,149,0,.95)
                !important;

            position:
                relative
                !important;

            z-index:
                1000000
                !important;
        }


        .${CLASSES.calibrationRegular} {

            outline:
                6px solid #00a8ff
                !important;

            outline-offset:
                4px
                !important;

            box-shadow:
                0 0 20px rgba(0,168,255,.95)
                !important;

            position:
                relative
                !important;

            z-index:
                1000000
                !important;
        }


        body.${CLASSES.calibrationMode}
        ${SELECTORS.seat} {

            cursor:
                crosshair
                !important;
        }


        #cfs-toast {

            position:
                fixed;

            top:
                20px;

            left:
                50%;

            transform:
                translateX(-50%);

            z-index:
                2147483647;

            min-width:
                300px;

            max-width:
                600px;

            padding:
                11px 16px;

            background:
                rgba(20,20,20,.97);

            color:
                white;

            border:
                1px solid rgba(255,255,255,.20);

            border-radius:
                8px;

            box-shadow:
                0 4px 18px rgba(0,0,0,.35);

            font-family:
                Arial,
                sans-serif;

            font-size:
                14px;

            text-align:
                center;

            pointer-events:
                none;

            display:
                none;
        }

    `;


    document.head.appendChild(
        style
    );


    // ========================================================
    // TOAST
    // ========================================================

    const toast =
        document.createElement(
            'div'
        );


    toast.id =
        'cfs-toast';


    document.documentElement
        .appendChild(
            toast
        );


    let toastTimer;


    function showToast(
        text,
        duration =
            3500
    ) {

        toast.textContent =
            text;


        toast.style.display =
            'block';


        clearTimeout(
            toastTimer
        );


        toastTimer =
            setTimeout(
                () => {

                    toast.style.display =
                        'none';

                },
                duration
            );
    }


    // ========================================================
    // WIDOCZNOŚĆ
    // ========================================================

    function isVisible(
        element
    ) {

        if (
            !element
        ) {

            return false;
        }


        const rect =
            element
                .getBoundingClientRect();


        const css =
            window.getComputedStyle(
                element
            );


        return (

            rect.width >
                0

            &&

            rect.height >
                0

            &&

            css.display !==
                'none'

            &&

            css.visibility !==
                'hidden'

            &&

            css.opacity !==
                '0'

        );
    }


    // ========================================================
    // AUTO DETECT SALI
    //
    // Stabilny mechanizm z v7.2+
    // ========================================================

    function detectRoom() {

        const elements = [

            ...document.querySelectorAll(
                SELECTORS.roomText
            )

        ];


        const candidates =
            [];


        for (
            const element
            of elements
        ) {

            if (
                element.children.length >
                3
            ) {

                continue;
            }


            const text =

                (
                    element.textContent ||
                    ''
                )

                .trim()

                .replace(
                    /\s+/g,
                    ' '
                );


            const match =
                text.match(
                    /^SALA\s*:?\s*(\d+)$/i
                );


            if (
                !match

                ||

                !isVisible(
                    element
                )
            ) {

                continue;
            }


            candidates.push({

                room:
                    match[
                        1
                    ],

                element

            });
        }


        if (
            !candidates.length
        ) {

            return null;
        }


        if (
            candidates.length ===
            1
        ) {

            return candidates[
                0
            ]
                .room;
        }


        const visibleSeats = [

            ...document.querySelectorAll(
                SELECTORS.seat
            )

        ]
        .filter(
            isVisible
        );


        if (
            !visibleSeats.length
        ) {

            return candidates[
                0
            ]
                .room;
        }


        let minX =
            Infinity;


        let minY =
            Infinity;


        let maxX =
            -Infinity;


        let maxY =
            -Infinity;


        for (
            const seat
            of visibleSeats
        ) {

            const rect =
                seat
                    .getBoundingClientRect();


            minX =
                Math.min(
                    minX,
                    rect.left
                );


            minY =
                Math.min(
                    minY,
                    rect.top
                );


            maxX =
                Math.max(
                    maxX,
                    rect.right
                );


            maxY =
                Math.max(
                    maxY,
                    rect.bottom
                );
        }


        const seatsCenterX =
            (
                minX +
                maxX
            )
            /
            2;


        const seatsCenterY =
            (
                minY +
                maxY
            )
            /
            2;


        const ranked =
            candidates.map(
                candidate => {

                    const rect =
                        candidate
                            .element
                            .getBoundingClientRect();


                    const centerX =
                        rect.left +
                        rect.width / 2;


                    const centerY =
                        rect.top +
                        rect.height / 2;


                    return {

                        ...candidate,

                        distance:
                            Math.hypot(

                                centerX -
                                seatsCenterX,

                                centerY -
                                seatsCenterY

                            )

                    };
                }
            );


        ranked.sort(
            (
                a,
                b
            ) =>
                a.distance -
                b.distance
        );


        return ranked[
            0
        ]
            .room;
    }


    // ========================================================
    // FIND SEAT
    // ========================================================

    function findSeat(
        dataTest
    ) {

        if (
            !dataTest
        ) {

            return null;
        }


        const candidates = [

            ...document.querySelectorAll(

                `${SELECTORS.seat}` +

                `[data-test="${CSS.escape(dataTest)}"]`

            )

        ];


        return (

            candidates.find(
                isVisible
            )

            ||

            null

        );
    }


    // ========================================================
    // SELECTED
    // ========================================================

    function isSelected(
        button
    ) {

        const img =
            button.querySelector(
                SELECTORS.seatImage
            );


        const src =
            (
                img?.src ||
                ''
            )
            .toLowerCase();


        return (

            src.includes(
                'selected_'
            )

            ||

            src.includes(
                '_selected'
            )

            ||

            button.getAttribute(
                'aria-selected'
            ) ===
                'true'

            ||

            button.getAttribute(
                'aria-pressed'
            ) ===
                'true'

        );
    }


    // ========================================================
    // AVAILABLE
    // ========================================================

    function isAvailable(
        button
    ) {

        if (
            button.disabled
        ) {

            return false;
        }


        if (
            button.getAttribute(
                'aria-disabled'
            ) ===
                'true'
        ) {

            return false;
        }


        if (
            isSelected(
                button
            )
        ) {

            return true;
        }


        const img =
            button.querySelector(
                SELECTORS.seatImage
            );


        const diagnostic = [

            button.className,

            button.getAttribute(
                'aria-label'
            ),

            button.getAttribute(
                'title'
            ),

            img?.src,

            img?.alt

        ]
        .filter(
            Boolean
        )
        .join(
            ' '
        )
        .toLowerCase();


        const unavailable = [

            'occupied',

            'unavailable',

            'disabled',

            'taken',

            'sold',

            'reserved',

            'blocked',

            'zajete',

            'zajęte',

            'niedostep',

            'niedostęp'

        ];


        return !unavailable.some(
            word =>
                diagnostic.includes(
                    word
                )
        );
    }


    // ========================================================
    // HIGHLIGHTS
    // ========================================================

    function clearHighlights() {

        document
            .querySelectorAll(

                ALL_HIGHLIGHT_CLASSES

                    .map(
                        className =>
                            `.${className}`
                    )

                    .join(
                        ','
                    )

            )
            .forEach(
                element => {

                    element.classList
                        .remove(
                            ...ALL_HIGHLIGHT_CLASSES
                        );
                }
            );
    }


    function applySeatHighlight(
        button,
        type
    ) {

        if (
            !button
        ) {

            return;
        }


        if (
            !isAvailable(
                button
            )
        ) {

            button.classList.add(
                CLASSES.unavailable
            );


            return;
        }


        const isPrimary =
            IS_WROCLAW_PASAZ
                ? type ===
                    'regular'
                : type ===
                    'vip';


        button.classList.add(

            isPrimary
                ? CLASSES.vip
                : CLASSES.regular

        );
    }


    // ========================================================
    // CALIBRATION
    // ========================================================

    const calibration = {

        active:
            false,

        room:
            null,

        step:
            null,

        vipButton:
            null

    };


    // ========================================================
    // AUTOSELECT STATE
    // ========================================================

    const autoSelectState = {

        context:
            null,

        attempted:
            new Set()

    };


    function syncAutoSelectContext(
        room
    ) {

        const context =
            `${location.href}|room:${room}`;


        if (
            autoSelectState
                .context !==
            context
        ) {

            autoSelectState.context =
                context;


            autoSelectState
                .attempted
                .clear();
        }
    }


    // ========================================================
    // AUTOSELECT VIP
    // ========================================================

    function maybeAutoSelectVip(
        room,
        button,
        dataTest
    ) {

        if (
            !AUTO_SELECT_PREFERRED

            ||

            calibration.active

            ||

            !button

            ||

            !dataTest
        ) {

            return;
        }


        if (
            isSelected(
                button
            )

            ||

            !isAvailable(
                button
            )
        ) {

            return;
        }


        const attemptKey =
            `${room}:${dataTest}`;


        if (
            autoSelectState
                .attempted
                .has(
                    attemptKey
                )
        ) {

            return;
        }


        autoSelectState
            .attempted
            .add(
                attemptKey
            );


        setTimeout(
            () => {

                if (
                    calibration.active
                ) {

                    return;
                }


                if (
                    !isVisible(
                        button
                    )
                ) {

                    return;
                }


                if (
                    isSelected(
                        button
                    )
                ) {

                    return;
                }


                if (
                    !isAvailable(
                        button
                    )
                ) {

                    return;
                }


                button.click();

            },
            AUTO_SELECT_DELAY_MS
        );
    }


    // ========================================================
    // UPDATE
    // ========================================================

    function updateHighlights() {

        if (
            calibration.active
        ) {

            return;
        }


        const room =
            detectRoom();


        if (
            !room
        ) {

            return;
        }


        syncAutoSelectContext(
            room
        );


        clearHighlights();


        const rows =
            TYPES.map(
                type => {

                    const dataTest =
                        getSavedSeat(
                            room,
                            type
                        );


                    const button =
                        findSeat(
                            dataTest
                        );


                    applySeatHighlight(
                        button,
                        type
                    );


                    if (
                        type ===
                            AUTO_SELECT_TYPE

                        &&

                        button
                    ) {

                        maybeAutoSelectVip(

                            room,

                            button,

                            dataTest

                        );
                    }


                    return {

                        sala:
                            room,

                        typ:
                            type.toUpperCase(),

                        klucz:
                            seatStorageKey(
                                room,
                                type
                            ),

                        dataTest:
                            dataTest ||
                            '',

                        znaleziono:
                            !!button,

                        zaznaczony:
                            button
                                ? isSelected(
                                    button
                                )
                                : '',

                        dostępne:
                            button
                                ? isAvailable(
                                    button
                                )
                                : ''

                    };
                }
            );


        if (
            DEBUG
        ) {

            console.table(
                rows
            );
        }
    }


    // ========================================================
    // START KALIBRACJI
    // ========================================================

    function startCalibration() {

        const room =
            detectRoom();


        if (
            !room
        ) {

            showToast(
                'Nie udało się automatycznie wykryć sali.'
            );


            return;
        }


        calibration.active =
            true;


        calibration.room =
            room;


        calibration.step =
            'vip';


        calibration.vipButton =
            null;


        clearHighlights();


        document.body
            .classList
            .add(
                CLASSES.calibrationMode
            );


        showToast(
            `Sala ${room}: kliknij ulubiony fotel VIP`
        );
    }


    // ========================================================
    // STOP KALIBRACJI
    // ========================================================

    function stopCalibration(
        cancelled =
            false
    ) {

        calibration.active =
            false;


        calibration.room =
            null;


        calibration.step =
            null;


        calibration.vipButton =
            null;


        document.body
            .classList
            .remove(
                CLASSES.calibrationMode
            );


        if (
            cancelled
        ) {

            showToast(
                'Kalibracja anulowana.'
            );
        }


        autoSelectState
            .attempted
            .clear();


        setTimeout(
            updateHighlights,
            150
        );
    }


    // ========================================================
    // F8 / ESC
    // ========================================================

    document.addEventListener(

        'keydown',

        event => {

            if (
                event.key ===
                'F8'
            ) {

                event.preventDefault();

                event.stopPropagation();

                event.stopImmediatePropagation();


                if (
                    calibration.active
                ) {

                    stopCalibration(
                        true
                    );

                }

                else {

                    startCalibration();
                }


                return;
            }


            if (
                event.key ===
                    'Escape'

                &&

                calibration.active
            ) {

                event.preventDefault();

                event.stopPropagation();


                stopCalibration(
                    true
                );
            }

        },

        true
    );


    // ========================================================
    // KLIK KALIBRACJI
    // ========================================================

    document.addEventListener(

        'click',

        event => {

            if (
                !calibration.active
            ) {

                return;
            }


            const target =
                event.target;


            if (
                !(
                    target instanceof
                    Element
                )
            ) {

                return;
            }


            const button =
                target.closest(
                    SELECTORS.seat
                );


            if (
                !button
            ) {

                return;
            }


            event.preventDefault();

            event.stopPropagation();

            event.stopImmediatePropagation();


            const dataTest =
                button.dataset.test;


            if (
                !dataTest
            ) {

                showToast(
                    'Nie udało się odczytać identyfikatora fotela.'
                );


                return;
            }


            // -----------------------------------------------
            // VIP
            // -----------------------------------------------

            if (
                calibration.step ===
                'vip'
            ) {

                try {

                    saveSeat(

                        calibration.room,

                        'vip',

                        dataTest

                    );


                    calibration.vipButton =
                        button;


                    button.classList.add(
                        CLASSES.calibrationVip
                    );


                    calibration.step =
                        'regular';


                    showToast(

                        `✓ Sala ${calibration.room}: ` +
                        `VIP zapisany. Kliknij REGULAR.`,

                        5000

                    );

                }

                catch (
                    error
                ) {

                    fail(
                        error
                    );


                    showToast(
                        '❌ Nie udało się zapisać VIP.'
                    );
                }


                return;
            }


            // -----------------------------------------------
            // REGULAR
            // -----------------------------------------------

            if (
                calibration.step ===
                'regular'
            ) {

                if (
                    button ===
                    calibration.vipButton
                ) {

                    showToast(
                        'To jest już VIP. Kliknij inny fotel regular.'
                    );


                    return;
                }


                try {

                    saveSeat(

                        calibration.room,

                        'regular',

                        dataTest

                    );


                    button.classList.add(
                        CLASSES.calibrationRegular
                    );


                    const room =
                        calibration.room;


                    showToast(

                        `✓ Sala ${room}: ` +
                        `VIP + REGULAR zapisane`,

                        5000

                    );


                    setTimeout(
                        () => {

                            stopCalibration(
                                false
                            );

                        },
                        800
                    );

                }

                catch (
                    error
                ) {

                    fail(
                        error
                    );


                    showToast(
                        '❌ Nie udało się zapisać REGULAR.'
                    );
                }
            }

        },

        true
    );


    // ========================================================
    // BACKUP
    // ========================================================

    function buildEffectiveConfig() {

        const config =
            {};


        for (
            const room
            of ROOM_NUMBERS
        ) {

            const vip =
                getSavedSeat(
                    room,
                    'vip'
                );


            const regular =
                getSavedSeat(
                    room,
                    'regular'
                );


            if (
                vip

                ||

                regular
            ) {

                config[
                    room
                ] = {

                    vip:
                        vip ||
                        null,

                    regular:
                        regular ||
                        null

                };
            }
        }


        return config;
    }


    function showConfig() {

        const rows =
            [];


        for (
            const room
            of ROOM_NUMBERS
        ) {

            rows.push({

                sala:
                    room,

                VIP:
                    getSavedSeat(
                        room,
                        'vip'
                    ) || '',

                VIP_source:
                    getSavedSeatSource(
                        room,
                        'vip'
                    ),

                REGULAR:
                    getSavedSeat(
                        room,
                        'regular'
                    ) || '',

                REGULAR_source:
                    getSavedSeatSource(
                        room,
                        'regular'
                    )

            });
        }


        console.table(
            rows
        );


        return rows;
    }


    function exportConfig() {

        const backup = {

            format:
                'CinemaFavouriteSeatsBackup',

            version:
                1,

            cinema:
                'Multikino Gdańsk',

            rooms:
                buildEffectiveConfig()

        };


        const json =
            JSON.stringify(
                backup,
                null,
                2
            );


        console.log(
            '[Cinema Seats] BACKUP:'
        );


        console.log(
            json
        );


        return json;
    }


    function importConfig(
        input
    ) {

        let parsed =
            input;


        if (
            typeof input ===
            'string'
        ) {

            try {

                parsed =
                    JSON.parse(
                        input
                    );

            }

            catch {

                throw new Error(
                    'Backup nie jest poprawnym JSON-em.'
                );
            }
        }


        const rooms =

            parsed?.rooms

            ||

            parsed;


        if (
            !rooms

            ||

            typeof rooms !==
                'object'
        ) {

            throw new Error(
                'Nieprawidłowy format backupu.'
            );
        }


        let savedCount =
            0;


        for (
            const room
            of ROOM_NUMBERS
        ) {

            const roomData =
                rooms?.[
                    room
                ];


            if (
                !roomData
            ) {

                continue;
            }


            for (
                const type
                of TYPES
            ) {

                const dataTest =
                    roomData
                        ?.[type];


                if (
                    typeof dataTest !==
                        'string'

                    ||

                    !dataTest.startsWith(
                        'seat-'
                    )
                ) {

                    continue;
                }


                saveSeat(
                    room,
                    type,
                    dataTest
                );


                savedCount++;
            }
        }


        autoSelectState
            .attempted
            .clear();


        updateHighlights();


        return savedCount;
    }


    function clearRoom(
        roomInput
    ) {

        const room =
            String(
                roomInput
            );


        if (
            !ROOM_NUMBERS.includes(
                room
            )
        ) {

            throw new Error(
                `Numer sali musi być od 1 do ${ROOM_NUMBERS.length}.`
            );
        }


        for (
            const type
            of TYPES
        ) {

            GM_deleteValue(

                seatStorageKey(
                    room,
                    type
                )

            );
        }


        autoSelectState
            .attempted
            .clear();


        updateHighlights();


        return true;
    }


    function autoSelectVipNow() {

        const room =
            detectRoom();


        if (
            !room
        ) {

            return false;
        }


        const dataTest =
            getSavedSeat(
                room,
                AUTO_SELECT_TYPE
            );


        const button =
            findSeat(
                dataTest
            );


        if (
            !button
        ) {

            return false;
        }


        autoSelectState
            .attempted
            .delete(
                `${room}:${dataTest}`
            );


        maybeAutoSelectVip(

            room,

            button,

            dataTest

        );


        return true;
    }


    // ========================================================
    // API MULTIKINO
    // ========================================================

    exposeApi({

        show:
            showConfig,

        export:
            exportConfig,

        import:
            importConfig,

        clearRoom,

        rehighlight:
            updateHighlights,

        detectRoom,

        autoSelectVip:
            autoSelectVipNow,

        autoSelectPreferred:
            autoSelectVipNow,

        cinemaProfile:
            CINEMA_PROFILE,

        version: SCRIPT_VERSION

    });


    // ========================================================
    // OBSERVER
    // ========================================================

    let timer;


    const observer =
        new MutationObserver(
            () => {

                if (
                    calibration.active
                ) {

                    return;
                }


                clearTimeout(
                    timer
                );


                timer =
                    setTimeout(
                        updateHighlights,
                        250
                    );
            }
        );


    observer.observe(
        document.body,
        {

            childList:
                true,

            subtree:
                true,

            attributes:
                true,

            attributeFilter: [

                'src',

                'data-seat-status',

                'aria-disabled',

                'disabled',

                'aria-selected',

                'aria-pressed'

            ]

        }
    );


    // ========================================================
    // START MULTIKINO
    // ========================================================

    setTimeout(
        updateHighlights,
        400
    );


    setTimeout(
        updateHighlights,
        1000
    );


    setTimeout(
        updateHighlights,
        2000
    );


    log(
        `${SCRIPT_VERSION} Multikino uruchomiona.`
    );
}

})();
