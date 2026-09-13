'use strict';
const SEATKEEPER_MESSAGES = {
  "pl": {
    "tagline": "Twoje miejsce w kinie.",
    "subtitle": "Ulubione miejsca. Wszystkie Twoje kina.",
    "language": "Język",
    "optionsTitle": "Ustawienia · SeatKeeper",
    "introTitle": "Wybierz swoje miejsca",
    "intro": "Nowa instalacja nie ma zapisanych ulubionych miejsc. Otwórz plan sali i naciśnij F8. Wybierz miejsce główne, a następnie alternatywne. Enter zapisuje jedno miejsce, Esc anuluje. W Multikinie wybierz najpierw VIP, potem zwykły fotel.",
    "backupTitle": "Kopia ustawień",
    "backupText": "Jeden plik ze wszystkimi zapisanymi miejscami oraz ich przypisaniem do kin i sal. Obsługujemy też eksport z Cinema Favourite Seats 10.2.",
    "export": "Eksportuj do pliku",
    "import": "Importuj z pliku",
    "previewTitle": "Podgląd importu",
    "previewNote": "Pozostałe ustawienia zostaną zachowane. Przed nadpisaniem warto wyeksportować obecną konfigurację.",
    "apply": "Zapisz importowane ustawienia",
    "cancel": "Anuluj",
    "savedTitle": "Zapisane kina i sale",
    "count": "Zapisanych wpisów: {count}",
    "searchLabel": "Szukaj kina, sali lub miejsca",
    "searchPlaceholder": "np. Helios, sala 2",
    "migrationTitle": "Przenosisz ustawienia z Violentmonkey?",
    "migration1": "W Cinema Favourite Seats 10.2 wybierz „Eksportuj ustawienia — wszystkie kina”.",
    "migration2": "Zaimportuj pobrany plik tutaj.",
    "migration3": "Wyłącz dotychczasowy userscript w Violentmonkey i odśwież strony kin.",
    "migrationNote": "SeatKeeper działa samodzielnie. Nie zawiera osobistych ani domyślnych miejsc. Po imporcie odśwież otwarte strony kin w dogodnym momencie — może to zmienić bieżący wybór miejsc.",
    "privacy": "Ustawienia pozostają w Twoim Firefoksie i plikach kopii. Bez konta i wysyłania ich na serwer.",
    "aboutTitle": "O rozszerzeniu",
    "aboutText": "SeatKeeper zapamiętuje ulubione miejsca w kinach, podświetla je na planie sali i próbuje wybrać dostępne miejsce.",
    "version": "Wersja",
    "author": "Autor",
    "year": "Rok",
    "nickname": "Pseudonim",
    "linkedinPending": "LinkedIn — oczekuje na adres profilu",
    "popupHint": "Na planie sali naciśnij F8, aby zapisać ulubione miejsca.",
    "popupNote": "Automatyczny wybór działa po zapisaniu lub zaimportowaniu preferencji. Sprawdź wybrane miejsce przed zakupem.",
    "openSettings": "Miejsca i kopie ustawień",
    "openError": "Nie udało się otworzyć ustawień.",
    "room": "sala",
    "allRooms": "pozostałe sale",
    "primary": "Ulubione",
    "alternate": "Alternatywne",
    "seatLabel": "rząd {row}, miejsce {seat}",
    "regular": "Zwykłe",
    "legacy": "starsze ustawienia",
    "noResults": "Brak wyników.",
    "empty": "Jeszcze nie masz zapisanych miejsc. Ustaw je klawiszem F8 albo zaimportuj kopię.",
    "noExport": "Brak zapisanych miejsc do eksportu. Wybierz je za pomocą F8 lub zaimportuj kopię.",
    "downloadReady": "Plik kopii został przygotowany do pobrania.",
    "tooLarge": "Plik jest za duży. Maksymalny rozmiar to 5 MB.",
    "emptyImport": "Plik nie zawiera zapisanych ustawień. Niczego nie zmieniono.",
    "importSummary": "Wpisów w pliku: {count}. Istniejących wpisów do nadpisania: {overwritten}.",
    "validImport": "Plik jest poprawny. Sprawdź podsumowanie i zatwierdź import.",
    "changedImport": "Ustawienia zmieniły się od przygotowania podglądu. Wybierz plik ponownie.",
    "importSuccess": "Ustawienia zapisane. Odśwież otwarte strony kin, aby zastosować nowy wybór miejsc.",
    "cancelledImport": "Import anulowany.",
    "loadError": "Nie udało się wczytać ustawień.",
    "saveError": "Nie udało się zapisać ustawień. Spróbuj ponownie.",
    "invalidFile": "Nie udało się odczytać kopii ustawień. Sprawdź format pliku JSON.",
    "cancelledCalibration": "Kalibracja anulowana.",
    "detectError": "Nie udało się wykryć kina lub sali.",
    "detectRoomError": "Nie udało się automatycznie wykryć sali.",
    "seatIdError": "Nie udało się odczytać identyfikatora fotela.",
    "vipError": "❌ Nie udało się zapisać VIP.",
    "regularError": "❌ Nie udało się zapisać REGULAR.",
    "differentSeat": "To jest już VIP. Kliknij inny fotel regular.",
    "selectedSeat": "wybrane miejsce",
    "calibrationSaved": "✓ Sala {room}: zapisano {label}",
    "calibrationStart": "Sala {room}: kliknij ULUBIONE miejsce. Esc = anuluj.",
    "resetRoom": "✓ Sala {room}: usunięto ustawienia tej sali.",
    "primaryPicked": "✓ Ulubione: {label}. Kliknij ALTERNATYWNE miejsce albo naciśnij Enter, aby zapisać bez alternatywy.",
    "vipStart": "Sala {room}: kliknij ulubiony fotel VIP",
    "vipSaved": "✓ Sala {room}: VIP zapisany. Kliknij REGULAR.",
    "bothSaved": "✓ Sala {room}: VIP + REGULAR zapisane",
    "languageError": "Nie udało się zapisać języka.",
    "github": "GitHub",
    "linkedin": "LinkedIn"
  },
  "en": {
    "tagline": "Your seat, remembered.",
    "subtitle": "Favourite seats. All your cinemas.",
    "language": "Language",
    "optionsTitle": "Settings · SeatKeeper",
    "introTitle": "Choose your seats",
    "intro": "A new installation has no saved favourite seats. Open a seating plan and press F8. Choose your primary seat, then an alternative. Enter saves a single seat; Esc cancels. At Multikino, choose a VIP seat first, then a regular seat.",
    "backupTitle": "Settings backup",
    "backupText": "One file with all your saved seats and their cinema and auditorium assignments. Cinema Favourite Seats 10.2 exports are supported too.",
    "export": "Export to file",
    "import": "Import from file",
    "previewTitle": "Import preview",
    "previewNote": "Other settings will be preserved. Consider exporting your current settings before overwriting them.",
    "apply": "Save imported settings",
    "cancel": "Cancel",
    "savedTitle": "Saved cinemas and auditoriums",
    "count": "Saved entries: {count}",
    "searchLabel": "Search cinema, auditorium or seat",
    "searchPlaceholder": "e.g. Helios, auditorium 2",
    "migrationTitle": "Moving from Violentmonkey?",
    "migration1": "In Cinema Favourite Seats 10.2, choose “Eksportuj ustawienia — wszystkie kina” (Export settings — all cinemas).",
    "migration2": "Import the downloaded file here.",
    "migration3": "Disable the old userscript in Violentmonkey and reload the cinema pages.",
    "migrationNote": "SeatKeeper works independently. It contains no personal or default seats. After importing, reload the open cinema pages at a convenient time — this can change your current seat selection.",
    "privacy": "Settings stay in your Firefox profile and backup files. No account and no settings uploads.",
    "aboutTitle": "About the extension",
    "aboutText": "SeatKeeper remembers favourite cinema seats, highlights them on seating plans and attempts to select an available preferred seat.",
    "version": "Version",
    "author": "Author",
    "year": "Year",
    "nickname": "Handle",
    "linkedinPending": "LinkedIn — profile URL pending",
    "popupHint": "Press F8 on a seating plan to save your favourite seats.",
    "popupNote": "Automatic selection starts once you save or import preferences. Check your selected seat before purchasing tickets.",
    "openSettings": "Seats and settings backups",
    "openError": "Could not open settings.",
    "room": "auditorium",
    "allRooms": "other auditoriums",
    "primary": "Favourite",
    "alternate": "Alternative",
    "seatLabel": "row {row}, seat {seat}",
    "regular": "Regular",
    "legacy": "legacy settings",
    "noResults": "No results.",
    "empty": "No saved seats yet. Set them with F8 or import a backup.",
    "noExport": "No saved seats to export. Choose them with F8 or import a backup.",
    "downloadReady": "Your backup file is ready to download.",
    "tooLarge": "The file is too large. Maximum size is 5 MB.",
    "emptyImport": "The file contains no saved settings. Nothing was changed.",
    "importSummary": "Entries in file: {count}. Existing entries to overwrite: {overwritten}.",
    "validImport": "The file is valid. Review the summary and confirm the import.",
    "changedImport": "Settings have changed since the preview was prepared. Select the file again.",
    "importSuccess": "Settings saved. Reload the open cinema pages to apply the new seat preferences.",
    "cancelledImport": "Import cancelled.",
    "loadError": "Could not load settings.",
    "saveError": "Could not save settings. Please try again.",
    "invalidFile": "Could not read the settings backup. Check the JSON file format.",
    "cancelledCalibration": "Calibration cancelled.",
    "detectError": "Could not detect the cinema or auditorium.",
    "detectRoomError": "Could not detect the auditorium automatically.",
    "seatIdError": "Could not read the seat identifier.",
    "vipError": "❌ Could not save the VIP seat.",
    "regularError": "❌ Could not save the regular seat.",
    "differentSeat": "This is already your VIP seat. Choose a different regular seat.",
    "selectedSeat": "selected seat",
    "calibrationSaved": "✓ Auditorium {room}: saved {label}",
    "calibrationStart": "Auditorium {room}: click your FAVOURITE seat. Esc = cancel.",
    "resetRoom": "✓ Auditorium {room}: removed this auditorium's settings.",
    "primaryPicked": "✓ Favourite: {label}. Click an ALTERNATIVE seat or press Enter to save without an alternative.",
    "vipStart": "Auditorium {room}: click your favourite VIP seat",
    "vipSaved": "✓ Auditorium {room}: VIP saved. Click a REGULAR seat.",
    "bothSaved": "✓ Auditorium {room}: VIP + REGULAR saved",
    "languageError": "Could not save the language.",
    "github": "GitHub",
    "linkedin": "LinkedIn"
  }
};

const SeatKeeperI18n = (() => {
    let language = 'en', initialized = false;
    const subscribers = new Set();
    const languageKey = 'seatkeeper.language';
    const normalize = value => value === 'pl' ? 'pl' : 'en';
    function t(key, params = {}) {
        return (SEATKEEPER_MESSAGES[language][key] || SEATKEEPER_MESSAGES.en[key] || key)
            .replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? '{' + name + '}'));
    }
    function apply(root = document) {
        root.documentElement?.setAttribute('lang', language);
        root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.getAttribute('data-i18n')); });
        root.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.getAttribute('data-i18n-placeholder')); });
        root.querySelectorAll('[data-language-picker]').forEach(el => { el.value = language; });
        if (root.body?.dataset.page === 'options') root.title = t('optionsTitle');
    }
    function change(value) {
        const next = normalize(value);
        if (language === next) return;
        language = next; subscribers.forEach(fn => fn());
    }
    async function init(api) {
        if (initialized) return;
        const saved = await api.storage.local.get(languageKey);
        language = saved[languageKey] === 'pl' || saved[languageKey] === 'en'
            ? saved[languageKey] : ((navigator.language || '').toLowerCase().startsWith('pl') ? 'pl' : 'en');
        api.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && changes[languageKey]) change(changes[languageKey].newValue);
        });
        initialized = true;
    }
    async function setLanguage(value, api) {
        const next = normalize(value); await api.storage.local.set({ [languageKey]: next }); change(next);
    }
    const exact = {
        'Kalibracja anulowana.': 'cancelledCalibration',
        'Nie udało się wykryć kina lub sali.': 'detectError',
        'Nie udało się automatycznie wykryć sali.': 'detectRoomError',
        'Nie udało się odczytać identyfikatora fotela.': 'seatIdError',
        '❌ Nie udało się zapisać VIP.': 'vipError',
        '❌ Nie udało się zapisać REGULAR.': 'regularError',
        'To jest już VIP. Kliknij inny fotel regular.': 'differentSeat',
        'wybrane miejsce': 'selectedSeat'
    };
    const errors = [
        ['Zbyt głęboko zagnieżdżone dane.', 'The data is nested too deeply.'],
        ['Niedozwolone pole w pliku ustawień.', 'The settings file contains a disallowed field.'],
        ['Nieprawidłowy wpis ustawień lub nieznany klucz.', 'Invalid settings entry or unknown key.'],
        ['Nieprawidłowe starsze ustawienia Multikina.', 'Invalid legacy Multikino settings.'],
        ['Plik ustawień jest zbyt duży (maksymalnie 5 MB).', 'The settings file is too large (maximum 5 MB).'],
        ['Nieobsługiwany format lub wersja kopii ustawień.', 'Unsupported backup format or version.'],
        ['Nieprawidłowa lista miejsc: ', 'Invalid seat list: '],
        ['Nieprawidłowy identyfikator fotela: ', 'Invalid seat identifier: '],
        ['Powtórzony klucz: ', 'Duplicate key: '],
        ['Nie udało się zweryfikować zapisu: ', 'Could not verify the saved value: '],
        ['Import przerwany; przywrócono poprzednie ustawienia. ', 'Import stopped; previous settings restored. ']
    ];
    const patterns = [
        [/^✓ Sala (.+): zapisano (.+)$/, 'calibrationSaved', ['room','label']],
        [/^Sala (.+): kliknij ULUBIONE miejsce\. Esc = anuluj\.$/, 'calibrationStart', ['room']],
        [/^✓ Sala (.+): przywrócono ustawienia wbudowane\.$/, 'resetRoom', ['room']],
        [/^✓ Ulubione: (.+)\. Kliknij ALTERNATYWNE miejsce albo naciśnij Enter, aby zapisać bez alternatywy\.$/, 'primaryPicked', ['label']],
        [/^Sala (.+): kliknij ulubiony fotel VIP$/, 'vipStart', ['room']],
        [/^✓ Sala (.+): VIP zapisany\. Kliknij REGULAR\.$/, 'vipSaved', ['room']],
        [/^✓ Sala (.+): VIP \+ REGULAR zapisane$/, 'bothSaved', ['room']]
    ];
    function message(value) {
        const text = String(value);
        if (exact[text]) return t(exact[text]);
        for (const [pattern,key,fields] of patterns) {
            const match = text.match(pattern);
            if (match) return t(key, Object.fromEntries(fields.map((field,index) => [field,match[index+1]])));
        }
        if (language === 'en') for (const [pl,en] of errors) if (text.startsWith(pl)) return en + text.slice(pl.length);
        return text;
    }
    return { t, apply, init, setLanguage, message, subscribe: fn => subscribers.add(fn), get language() { return language; } };
})();
