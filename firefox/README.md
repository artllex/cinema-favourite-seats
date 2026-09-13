# SeatKeeper for Firefox

**Your favourite seat, remembered.** SeatKeeper is a standalone Firefox extension based on Cinema Favourite Seats 10.2. It requires no userscript manager or Violentmonkey.

## Features

- Highlights saved seats and attempts to select an available favourite automatically.
- Retains all nine cinema integrations and the built-in cinema/auditorium profiles.
- F8 calibration, including the separate VIP/regular workflow for Multikino.
- Toolbar popup and a Polish settings page with searchable saved cinema/auditorium entries.
- Export/import of custom preferences, compatible with the JSON files exported by the Cinema Favourite Seats 10.2 menu.
- Firefox-local storage; no analytics, account, remote code, or settings uploads.

## Install the unsigned development build

Requires Firefox Desktop 142 or newer.

1. Extract `seatkeeper-1.0.0-firefox-unsigned.zip`.
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…** and select the extracted `manifest.json`.
4. Grant access to the supported cinema websites if Firefox prompts, then reload those pages.

This is a **temporary development installation**, removed when Firefox restarts. The ZIP is not a signed, permanently installable add-on. For permanent installation in regular Firefox, submit this package to Mozilla for signing, using the **unlisted / self-distributed** channel if private distribution is desired. Signing has not been performed. See [Mozilla's signing documentation](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/).

## Move your existing seats

1. In Cinema Favourite Seats 10.2, select **Eksportuj ustawienia — wszystkie kina** in Violentmonkey.
2. Open SeatKeeper's toolbar popup, then **Miejsca i kopie ustawień**.
3. Choose **Importuj z pliku**, review the summary, and confirm.
4. Disable the old userscript and reload cinema pages to avoid two scripts selecting seats simultaneously.

The import merges preferences, overwriting only matching keys. Export your current preferences first to retain a copy. Built-in defaults and cinema support are part of the extension rather than the backup. Old console-only Multikino exports are not supported. Firefox cannot directly access another extension's private storage, so migration uses the JSON file.

## Supported sites

Multikino, Kino Spektrum, Gdyńskie Centrum Filmowe, Museum of the Second World War, Instytut Kultury Miejskiej, Helios, Cinema One, Cinema City and Kino Nowe Horyzonty. Support is limited to the cinema profiles and seating layouts implemented by the original adapters; it does not guarantee every location on those domains.

## Permissions and privacy

`storage` saves preferences in the Firefox profile. Host permissions cover only the cinema domains matched by the original userscript. Content scripts inspect and interact with their seating plans. No browsing-history, downloads, cookies, broad all-sites, or network-request permissions are requested. There is no telemetry or developer server. Exported JSON files are saved locally by your browser. Uninstalling the extension may remove its local settings; export first if you need to retain them.

The old page-visible `CinemaSeats` helper API is not exposed by this extension. Privileged storage remains in the isolated extension context. Native Firefox storage writes are queued per page, while a local cache preserves the synchronous reads required by the seating adapters. Write failures are reported and the cache is reconciled with persisted storage.

## Development

The installable source is in `extension/`. No compilation is required. With Node.js and npm:

```sh
npm install
npm test
npm run lint
npm run build
```

Automated tests cover native storage initialization, writes, cross-tab updates, failure recovery, backup compatibility and manifest constraints. They do not prove live cinema booking compatibility. F8 and booking interactions still need manual testing in Firefox against the current cinema sites.
