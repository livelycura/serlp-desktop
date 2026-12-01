# SERLP for Windows and Mac

The SERLP desktop app: [app.serlp.com](https://app.serlp.com) in its own window. It is a small Electron app. The window shows the live web app, so web releases reach desktop users straight away. The app adds:

- desktop notifications and a tray icon (closing the window keeps SERLP running there)
- a page that retries when there's no connection
- its own windows for SERLP pages opened in a new tab (POS, the orders pipeline)
- settings in the SERLP menu (File on Windows) and the tray: open at login, and the screen SERLP opens on
- automatic updates of the app itself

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

Mac installers must be signed and notarized, or macOS refuses to open them. The workflow builds them once these repository secrets are set; until then it publishes Windows only.

| Secret                   | Purpose                                                                  |
| ------------------------ | ------------------------------------------------------------------------ |
| `MACOS_CSC_LINK`         | Developer ID Application certificate, `.p12` file as base64              |
| `MACOS_CSC_KEY_PASSWORD` | Password of that `.p12`                                                  |
| `APPLE_API_KEY_P8`       | App Store Connect API key (`AuthKey_XXXX.p8` contents), for notarization |
| `APPLE_API_KEY_ID`       | That key's ID                                                            |
| `APPLE_API_ISSUER`       | Issuer ID shown above the keys list in App Store Connect                 |

Copyright © LivelyCura Ltd. All rights reserved.
