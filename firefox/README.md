# SeatKeeper for Firefox

**Your favourite seat, remembered.** SeatKeeper is a standalone Firefox extension. It requires no Violentmonkey.

## Version 1.1.0

- **No built-in favourite seats.** A fresh installation selects nothing until you calibrate with F8 or import your own settings.
- Polish and English, selected in the settings page. Your choice persists and applies to calibration messages on cinema pages too.
- A dark interface matching the other Artllex extensions.
- An About card: **Arkadiusz Pajda · Artllex · 2026**, with [GitHub](https://github.com/Artllex) and [LinkedIn](https://www.linkedin.com/in/arkadiusz-pajda).
- Searchable saved cinema/auditorium entries and local JSON backup/import.
- All nine cinema integrations retained; existing saved preferences stay in Firefox storage.

## Install the unsigned development build

Requires Firefox Desktop 142 or newer.

1. Download and extract [seatkeeper-1.1.0-firefox-unsigned.zip](releases/seatkeeper-1.1.0-firefox-unsigned.zip).
2. Open `about:debugging#/runtime/this-firefox`.
3. Choose **Load Temporary Add-on…** and select the extracted `manifest.json`.
4. Allow access to supported cinema websites when prompted, then reload those pages.

This temporary development installation is removed when Firefox restarts. Permanent installation in regular Firefox requires Mozilla signing. For private distribution, choose **unlisted / self-distributed** signing. This build has not been signed. See [Mozilla signing documentation](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/).

When updating, retain the same extension ID and Firefox profile to preserve saved settings; exporting first provides a separate copy. Do not run SeatKeeper and the old userscript together.

## Set your seats

Open a supported seating plan and press **F8**. Select a primary seat and an alternative; **Enter** after the first click saves only the primary seat. **Esc** cancels. Outside Multikino, **Shift + F8** clears the current auditorium's explicit override.

Multikino uses its original two-step flow: first a VIP seat, then a regular seat. Press F8 again or Esc to cancel.

A fresh installation has no default seats, including no generic VI/1 or VI/2 selection. Cinema names and room-detection rules are retained as integration metadata. The former KNH room heuristics based on private seat coordinates were removed; a recognizable auditorium heading is required.

## Import and export

Open the toolbar popup and choose **Seats and settings backups** / **Miejsca i kopie ustawień**.

Export creates one JSON file containing saved preferences for all cinema/auditorium keys. Import validates the complete file, previews entries and overwrites, and preserves unrelated settings. Files exported by the Cinema Favourite Seats 10.2 menu remain compatible; the older console-only Multikino format is not supported.

Personal backups are not included in the extension or source package. Importing a private backup restores preferences only in that Firefox profile. A per-cinema fallback can be represented by a saved `room.default` entry; explicit auditorium preferences take priority.

After importing, reload cinema pages at a convenient time: reloading can change your current seat selection. Language is an independent local extension preference and is not included in the seat-only JSON format.

## Supported cinemas

Multikino, Kino Spektrum, Gdyńskie Centrum Filmowe, Museum of the Second World War, Instytut Kultury Miejskiej, Helios, Cinema One, Cinema City and Kino Nowe Horyzonty. Support is limited to the implemented profiles and page layouts.

## Privacy and permissions

The extension stores settings using Firefox `storage.local`. Host permissions are limited to the supported cinema domains. It does not upload settings, use analytics, load remote code, or require an account. JSON downloads stay on your computer. No private favourite seats are embedded in the shipped source, comments, tests or ZIP.

The former page-visible helper API is not exposed. Cinema adapters use isolated extension storage and queued native writes, with failure reporting and cache reconciliation. Uninstalling can remove local settings; export a copy if you need to retain them.

## Development and verification

The installable source is in `extension/`. No compilation is required.

```sh
npm install
npm test
npm run lint
npm run build
```

The pnpm lockfile is also included; `pnpm install --frozen-lockfile` reproduces the dependency resolution. Tests cover native storage, cross-cinema backup compatibility, both UI languages, language persistence, import preview/cancellation/apply, author metadata and absence of embedded favourite seats. Live cinema booking flows have not been verified as part of this update.

© 2026 Arkadiusz Pajda · Artllex

## License

MIT — Copyright (c) 2026 Arkadiusz Pajda (Artllex). See [LICENSE](../LICENSE).

[English store description](publication/description.en.txt) · [Polski opis](publication/description.pl.txt)
