# SERLP for Windows and Mac

The SERLP desktop app: [app.serlp.com](https://app.serlp.com) in its own window. It is a small Electron app. The window shows the live web app, so web releases reach desktop users straight away. The app adds:

- desktop notifications that keep coming while the window is closed (see below)
- a page that retries when there's no connection
- its own windows for SERLP pages opened in a new tab (POS, the orders pipeline)
- settings in the SERLP menu (File on Windows) and the tray: open at login, and the screen SERLP opens on
- automatic updates of the app itself

## Running in the background

New orders only reach a SERLP that is running, so SERLP keeps running when its window is closed:

- **Closing the window** (X on Windows, the red button or Cmd+W on a Mac) hides it. SERLP stays in the tray by the clock on Windows (it may be under the ^ arrow) and in the menu bar on a Mac, and new orders still pop up. The first time, a notification says so.
- **Quit** (in the tray menu, the SERLP or File menu, or Cmd+Q) asks first, because a quit SERLP can't show new orders.
- **Open at Login** is on for new installs, so SERLP is running again after the computer restarts. Turning it off sticks.
- **Windows:** a new-order notification stays on screen until someone opens or dismisses it. A click on the tray icon opens SERLP; a right-click shows its menu.
- **Updates:** SERLP that never quits would never install its updates. Once an update has downloaded and every SERLP window has been closed for a minute, SERLP restarts into the update and stays in the background.

Download: [serlp.com/download](https://serlp.com/download), or the newest release here: [Releases](https://github.com/livelycura/serlp-desktop/releases/latest).

## Develop

Needs Node 22.12 or newer and Yarn 1.

```bash
yarn install
yarn build          # type-check and bundle src/ into dist/
yarn electron .     # open it
```

In development the window opens `http://localhost:5173`, the web app's own dev server; set `DESKTOP_DEV_SERVER_URL` to open another address. A packaged app opens `https://app.serlp.com`, or `https://staging.app.serlp.com` for the Preview build (`electron-builder.preview.yml`).

To try a packaged app: `yarn build && yarn electron-builder --dir` puts an unpacked app in `release/`. The Windows installer is built on Windows (the release workflow does that).

The web app finds the desktop app through `window.serlpDesktop` (`src/preload.cts`) and the `serlp-desktop-app` class on `<html>`.

## Release

Run the **Release** workflow (Actions → Release → Run workflow) when the app itself changes. Pick the channel (production or preview); leave the version empty for the next one. It builds the installers and publishes them as a release of this repository:

- `https://serlp.com/download/windows`, `/download/mac` and `/download/mac-intel` send people to the newest installer in [the latest release](https://github.com/livelycura/serlp-desktop/releases/latest).
- Installed apps check the releases every 4 hours and update themselves. Preview releases are pre-releases: only the Preview app takes them.

Windows installers are not signed yet, so Windows shows "Windows protected your PC" the first time (More info, then Run anyway).

Mac installers are signed ad hoc for now (no Apple certificate). The first time, macOS says it can't check SERLP for malicious software: click Done, then open System Settings, Privacy & Security, and click Open Anyway next to SERLP. A Mac copy can't update itself this way; it shows a notification when a new version is out, and a click downloads the installer.

Once these repository secrets are set, the workflow signs the Mac app with the Developer ID certificate and has Apple notarize it instead: it then opens without a warning and updates itself.

| Secret                   | Purpose                                                                  |
| ------------------------ | ------------------------------------------------------------------------ |
| `MACOS_CSC_LINK`         | Developer ID Application certificate, `.p12` file as base64              |
| `MACOS_CSC_KEY_PASSWORD` | Password of that `.p12`                                                  |
| `APPLE_API_KEY_P8`       | App Store Connect API key (`AuthKey_XXXX.p8` contents), for notarization |
| `APPLE_API_KEY_ID`       | That key's ID                                                            |
| `APPLE_API_ISSUER`       | Issuer ID shown above the keys list in App Store Connect                 |

Copyright © LivelyCura Ltd. All rights reserved.
