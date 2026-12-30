<div align="center">

<img src="resources/icon.png" width="88" alt="ATC-Helper">

# ATC-Helper

**Your IVAO control session, in order.**<br>
Sets up the position, checks the connection and shows arrivals, departures and alerts next to Aurora.

[![Tests](https://github.com/Bernardo-vignatti/atc-helper/actions/workflows/tests.yml/badge.svg)](https://github.com/Bernardo-vignatti/atc-helper/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-7FDCC0)](LICENSE)
![Windows](https://img.shields.io/badge/PC-Windows%2010%2F11-18231F)
![IVAO Aurora](https://img.shields.io/badge/works%20with-IVAO%20Aurora-18231F)
![Electron](https://img.shields.io/badge/Electron-45-47848f?logo=electron&logoColor=white)

[**Download**](https://github.com/Bernardo-vignatti/atc-helper/releases/latest)

<p align="center">
  <img src="docs/control.png" width="760" alt="Control screen: arrivals with orange strips, departures with blue strips, an emergency highlighted, the selected flight and timers">
</p>
<p align="center">
  <img src="docs/prepare.png" width="520" alt="Session setup: position selector, runway drawing with the wind crossing it and the runways in use">
  &nbsp;
  <img src="docs/compact.png" width="172" alt="Compact strip that stays on top, next to Aurora">
</p>

</div>

## Why it exists

Opening a position means juggling weather, runways, transition level, ATIS and NOTAMs before the first call, and then watching everything at once. ATC-Helper walks you through the setup, checks that what went live matches what you planned, and keeps the few things that need you in plain sight. Aurora stays in charge.

## Features

| | |
|---|---|
| 🧭 **Guided session** | Prepare, copy the ATIS, verify, control and wrap up. |
| 🛬 **Runway from the wind** | Draws the airport's runways, works out headwind, tailwind and crosswind, and suggests one. |
| 📋 **ATIS ready to paste** | Every field in Aurora's order, with saved remarks for each airport. |
| ✅ **Verification** | Compares the callsign, VID, runways and levels on the network with your plan. |
| 🎞️ **Live strips** | Arrivals by estimated time, departures by phase. A strip that needs you slides out of line. |
| 🚨 **Useful alerts** | 7500, 7600 and 7700, wrong or repeated squawk, tailwind, old ATIS, missing flight plan, cruise level for the track. |
| ⏱️ **Timers** | Wake turbulence after takeoff, reminders for a flight and free timers. |
| 📌 **Compact strip** | Stays on top, next to Aurora. |
| 🔔 **System tray** | Keeps running by the clock and notifies you of what is urgent. |
| 🌎 **Two languages** | English and Portuguese. Switch at any time, even during a session. |
| 🎓 **Training mode** | A make-believe Aurora and traffic to try everything offline. |
| ⬆️ **Updates itself** | Finds new versions on GitHub, downloads in the background and installs on exit. Never during a session. |

It covers more than 14,000 airports.

## How it works

Aurora has a third-party port for tools like this one. ATC-Helper reads it on your PC and combines it with public data.

| What | Where from |
|---|---|
| Traffic, labels, selected flight and ATIS | Aurora, TCP port 1130 |
| Pilots, flight plans and controllers online | IVAO's public feed, every 20 s |
| METAR | Aurora, IVAO and NOAA; the newest report wins |
| TAF | NOAA, then IVAO |
| NOTAMs | IVAO, plus DECEA's AISWEB with your own free key |
| Airports and runways | OurAirports |

```
Aurora (TCP 1130) ─┐
IVAO public data ──┼─> src/main/engine.ts ── one state ──> window, tray and notifications
NOAA and AISWEB ───┘        │
                            └── src/shared/   the rules: runways, transition level, alerts, checks
```

Each source fails on its own: if one goes down, the others keep working.

**It does not change your traffic.** This version only reads Aurora. The one command with a visible effect centers your own screen on the flight you clicked. Aurora has no command to publish an ATIS, so you paste it.

## Requirements

- Windows 10 or 11
- IVAO Aurora and an IVAO account

## Quick start

1. Download `ATC-Helper-Setup-<version>.exe` from the [latest release](../../releases/latest) and open it. It installs for your user only, without administrator rights.
   - The installer is not code-signed, so SmartScreen may warn you: click **More info › Run anyway**.
2. In Aurora, press **F7**, open **Other** and set **3rd Party Software Access** to **YES**. You do this only once.
3. Click **Start controlling**, or **Train with the simulator** to try it without connecting.

## Troubleshooting

| Problem | What to try |
|---|---|
| Aurora light stays off | Check step 2 and make sure Aurora is open. |
| "Aurora is off position" | The callsign in Aurora is not the one you prepared. |
| No runway suggested | The wind is calm or variable. Pick one by the local procedure. |
| Transition level is empty | It is worked out only for Brazil, and needs the transition altitude. Type it in elsewhere. |
| A flight is missing | Arrivals show up to 60 minutes out. Change it in **Settings**. |

## Development

Needs Node.js 22.12 or newer.

```powershell
npm install
npm run dev        # opens the app
npm run sim        # fake Aurora on port 1130
npm test           # rules, Aurora protocol, sources and updates
npm run test:e2e   # drives the whole app and an update (needs Playwright)
npm run dist       # installer in dist\
npm run icons      # icons and installer art (needs Playwright)
```

The rules live in `src/shared/` with no interface, the Aurora client and data sources in `src/main/`, the simulator in `src/sim/` and the React interface in `src/renderer/`. Texts are written in English in the code and translated in `src/shared/pt.ts`; a test points out any that is missing. Pushing a `v*` tag builds, installs and tests the app on Windows, then publishes the release.

## Known limitations

- Windows only.
- The transition level is an estimate when the transition altitude is above 9,000 ft. The app says so.
- No wake interval is suggested behind a SUPER aircraft.
- Real NOTAMs are available only for Brazil.
- The installer is not code-signed.

## Credits

- [OurAirports](https://ourairports.com/data/) for airports and runways (public domain).
- [B612](https://b612-font.com/) typeface, designed by Airbus for cockpit displays (OFL).
- [Aurora Flight Strips](https://github.com/Mauro331144/Aurora-Flight-Strips) and [Vector ATC](https://github.com/sluucke/vector-atc) (MIT), whose notes on real Aurora and AISWEB replies helped.
- Full list in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Disclaimer

ATC-Helper is an independent project, not affiliated with or endorsed by IVAO or DECEA. For simulation only.

## License

[MIT](LICENSE) © 2026 Bernardo Vignatti
