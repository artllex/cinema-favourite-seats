# Cinema Favourite Seats

A browser userscript that highlights favourite seats and automatically selects an available preferred seat on supported Polish cinema booking websites.

**Violentmonkey is required to run this script.** Install the extension from the [official Violentmonkey website](https://violentmonkey.github.io/).

Current script version: **10.1**.

## Features

- Highlight favourite seats and alternative choices on supported seating plans.
- Automatically select a preferred seat when available.
- Save seat preferences for individual cinemas and auditoriums using Violentmonkey storage.
- Set or update preferences directly on a seating plan with **F8**.
- Use built-in seat preferences for selected auditoriums, or replace them with your own.
- Handle dynamically updated seating plans with site-specific integrations.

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

## Storage and permissions

Preferences are stored through Violentmonkey's `GM_getValue`, `GM_setValue`, and `GM_deleteValue` APIs. The script also requests `unsafeWindow` to interact with supported pages and expose its `CinemaSeats` helper API. It runs at `document-idle` on the HTTPS domains listed in its metadata.

## Source and validation

This repository contains the supplied version 10.1 userscript. Conversation formatting was removed from the metadata and code-block wrapper so the file can be installed as JavaScript; the script's behaviour was preserved.

JavaScript syntax was checked with:

```sh
node --check cinema-favourite-seats.user.js
```

Live booking flows have not been tested as part of this import. Cinema website changes may require updates to the relevant integration.
