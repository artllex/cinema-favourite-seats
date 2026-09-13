# Cinema Favourite Seats

**Standalone Firefox extension:** [SeatKeeper](firefox/README.md) — no Violentmonkey required. Includes a toolbar panel, searchable saved cinema/auditorium settings, and compatible JSON import/export. The original userscript remains available below.

A browser userscript that highlights favourite seats and automatically selects an available preferred seat on supported Polish cinema booking websites.

**Violentmonkey is required to run this script.** Install the extension from the [official Violentmonkey website](https://violentmonkey.github.io/).

Current script version: **10.2**.

## Features

- Highlight favourite seats and alternative choices on supported seating plans.
- Automatically select a preferred seat when available.
- Save seat preferences for individual cinemas and auditoriums using Violentmonkey storage.
- Set or update preferences directly on a seating plan with **F8**.
- Use built-in seat preferences for selected auditoriums, or replace them with your own.
- Handle dynamically updated seating plans with site-specific integrations.
- Export saved settings for all cinemas to one JSON file and import them on another browser or computer.

The script's on-page messages and source comments are primarily in Polish.

## Supported websites

| Cinema / venue | Website matched by the script |
| --- | --- |
| Multikino | `multikino.pl` and its subdomains |
| Kino Spektrum | `bilety.kinospektrum.pl` |
| Gdyńskie Centrum Filmowe (GCF) | `bilet.gcf.org.pl` |
| Museum of the Second World War | `bilety.muzeum1939.pl` |
| Instytut Kultury Miejskiej (IKM) | `bilety.ikm.gda.pl` |
| Helios | `bilety.helios.pl` |
| Cinema One | `bilety.cinemaone.pl` |
| Cinema City | `tickets.cinema-city.pl` |
| Kino Nowe Horyzonty | `kinonh.pl` and its subdomains |

These are the integrations included in the supplied code. Built-in preferences cover selected auditoriums; matching a domain does not guarantee that every location or seating layout is supported. Multikino includes profiles for Gdańsk and Wrocław Pasaż Grunwaldzki.

## Installation

1. Install and enable **[Violentmonkey](https://violentmonkey.github.io/)** in your browser.
2. Sign in to GitHub with an account that can access this private repository.
3. Open [`cinema-favourite-seats.user.js`](cinema-favourite-seats.user.js) and copy the complete file, including the `// ==UserScript==` metadata header.
4. Open Violentmonkey, create a new script, and replace its template with the copied code.
5. Save and enable the script, then reload a supported cinema booking page.

No build step or package installation is needed. GitHub access is needed to obtain the script; it runs through Violentmonkey on the matched cinema websites.

## Usage

Open a screening's seating plan. The script attempts to detect the cinema and auditorium, highlight saved preferences, and select an available preferred seat. Confirm that the selected seat matches your preference before continuing with your booking.

### Calibration on sites other than Multikino

| Action | Effect |
| --- | --- |
| **F8** | Start calibration, or cancel it if already active. |
| First seat click | Choose your favourite seat. |
| Second seat click | Choose an alternative seat and save both choices. |
| **Enter** after the first click | Save only the favourite seat. |
| **Esc** | Cancel calibration. |
| **Shift + F8** | Restore built-in preferences for the current auditorium. |

### Multikino calibration

Press **F8**, then follow the on-page prompts to select the **VIP** seat first and the **regular** seat second. Press **F8** again or **Esc** to leave calibration. Multikino uses its own calibration flow; the Enter and Shift + F8 actions listed above apply to the other integrations.

## Export and import settings

On any supported cinema website, open the **Violentmonkey extension menu** and find the commands belonging to **Cinema Favourite Seats**:

- **Eksportuj ustawienia — wszystkie kina** (Export settings — all cinemas): downloads a dated `.json` file containing saved seat preferences and their cinema/auditorium identifiers across every supported integration, including both Multikino profiles and older saved Multikino settings. You do not need to visit each cinema separately.
- **Importuj ustawienia z pliku…** (Import settings from a file): select an exported JSON file. The script validates the entire file and shows the number of entries and existing entries that will be overwritten before asking you to continue.

Import merges the file into your settings. Entries present in the file replace matching saved entries; other settings remain unchanged. Export your existing settings first if you want to keep a copy. An empty backup makes no changes. Invalid or unsupported files are rejected before writing; if a storage write fails, the importer attempts to restore the previous values and reports the outcome.

After importing, **reload the open cinema pages** to load the new preferences. Reloading can change your current seat selection, so choose an appropriate moment during your booking.

The backup contains saved custom settings, not the cinema integrations and default seats embedded in the script. Install the same or a newer script version on the destination browser to retain those built-in definitions. If you only use built-in defaults and have never saved a preference, export explains that there are no saved settings to download.

Files stay on your computer; this feature does not upload them to a server. Only the versioned JSON format exported by this menu is accepted (up to 5 MB). The older Multikino console-only export format is not an input format for this menu.

To upgrade from 10.1, replace the existing script with the complete 10.2 file, including its updated metadata header, and save it in Violentmonkey. Keep the existing installation so its saved preferences are retained. Reload a supported page to make the new menu commands available.

## Storage and permissions

Preferences are stored through Violentmonkey's `GM_getValue`, `GM_setValue`, and `GM_deleteValue` APIs. `GM_listValues` enumerates saved settings across cinemas, and `GM_registerMenuCommand` provides the export/import commands. The script also requests `unsafeWindow` to interact with supported pages and expose its `CinemaSeats` helper API. It runs at `document-idle` on the HTTPS domains listed in its metadata.

## Source and validation

The original 10.1 import preserved the supplied script, removing conversation formatting from its metadata and code-block wrapper. Version 10.2 adds file-based settings backup and restore without changing the cinema-specific seat-selection integrations.

JavaScript syntax was checked with:

```sh
node --check cinema-favourite-seats.user.js
node --test tests/settings-backup.test.cjs
```

Automated tests use simulated Violentmonkey storage and browser elements to cover cross-cinema export/import, merge behaviour, cancellation, malformed files, storage failure recovery, and the menu file flows. Live booking flows have not been tested as part of this update. Cinema website changes may require updates to the relevant integration.
