import { readFile } from "node:fs/promises";
import {
  app,
  BrowserWindow,
  type BrowserWindowConstructorOptions,
  Menu,
  nativeImage,
  Tray,
} from "electron";
import {
  desktopIpcChannels,
  desktopPaths,
  desktopUpdateCheckIntervalMs,
  getDesktopDevServerUrl,
  readDesktopSettings,
} from "./config.js";
import { registerDesktopIpcHandlers } from "./ipc.js";
import { buildApplicationMenu, buildTrayMenu } from "./menu.js";
import {
  getUrlOrigin,
  isAllowedAppNavigation,
  openExternalUrl,
  toAppPageUrl,
} from "./navigation.js";
import {
  closeDesktopNotifications,
  restoreDesktopWindow,
  showDesktopNotification,
} from "./notifications.js";
import { restrictDesktopPermissions } from "./permissions.js";
import { getStartScreenPath } from "./startScreen.js";
import {
  checkForUpdates,
  configureAutoUpdater,
  restartToUpdate,
  type DesktopUpdateStatus,
} from "./updater.js";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let updateCheckTimer: ReturnType<typeof setInterval> | null = null;
let isQuitting = false;
// The main window was closed (hidden to the tray), not just minimized.
let isMainWindowClosed = false;

// Chromium's code for a navigation that was cancelled, e.g. an external link
// the window handed to the browser. It is not a failed load.
const ABORTED_LOAD_ERROR_CODE = -3;

const isDevelopment = !app.isPackaged;
const desktopSettings = readDesktopSettings();
// The window shows the live SERLP web app (the Vite dev server in development).
const appUrl = isDevelopment
  ? getDesktopDevServerUrl()
  : desktopSettings.appUrl;
const appOrigin = getUrlOrigin(appUrl) ?? "";
const appName = app.getName();
const trayIconSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <path fill="#000" d="M12 2a7 7 0 0 0-7 7v4.6l-1.7 2.6A1.15 1.15 0 0 0 4.25 18h15.5a1.15 1.15 0 0 0 .96-1.8L19 13.6V9a7 7 0 0 0-7-7Zm0 20a3 3 0 0 0 2.83-2H9.17A3 3 0 0 0 12 22Z"/>
  </svg>
`;

const sendUpdateStatus = (
  status: DesktopUpdateStatus,
  details?: Record<string, unknown>
) => {
  mainWindow?.webContents.send(desktopIpcChannels.update, { status, details });
};

const sendFullscreenStatus = (window: BrowserWindow) => {
  window.webContents.send(desktopIpcChannels.fullscreen, window.isFullScreen());
};

const injectDesktopStyles = async (window: BrowserWindow) => {
  const desktopCss = await readFile(desktopPaths.desktopStyles, "utf8");
  await window.webContents.insertCSS(desktopCss, { cssOrigin: "author" });
};

const showOfflinePage = (window: BrowserWindow, retryUrl: string) => {
  void window.loadFile(desktopPaths.offlinePage, {
    query: { retry: retryUrl },
  });
};

// The screen chosen under Start Screen (Home by default).
const getStartUrl = () => {
  return toAppPageUrl(new URL(getStartScreenPath(), appUrl).toString());
};

/**
 * Brings SERLP back from the Dock, the tray or opening it again. After the
 * window was closed this is a fresh start, so it opens on the start screen;
 * after minimizing it comes back as it was.
 */
const reopenMainWindow = () => {
  if (mainWindow && isMainWindowClosed) {
    isMainWindowClosed = false;
    mainWindow.loadURL(getStartUrl()).catch(() => {
      // did-fail-load has already shown the offline page.
    });
  }

  restoreDesktopWindow(mainWindow);
};

const quitApp = () => {
  isQuitting = true;
  app.quit();
};

// The menu bar and the tray menu, rebuilt after a setting changes so they show it.
const refreshMenus = () => {
  Menu.setApplicationMenu(buildApplicationMenu({ onChange: refreshMenus }));
  tray?.setContextMenu(
    buildTrayMenu({
      onChange: refreshMenus,
      onShow: reopenMainWindow,
      onQuit: quitApp,
    })
  );
};

const createTray = () => {
  if (tray) {
    return;
  }

  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(
    trayIconSvg
  ).toString("base64")}`;
  const icon = nativeImage.createFromDataURL(dataUrl).resize({
    height: 18,
    width: 18,
  });

  if (process.platform === "darwin") {
    icon.setTemplateImage(true);
  }

  tray = new Tray(icon);
  tray.setToolTip(appName);
  refreshMenus();
  tray.on("double-click", () => {
    reopenMainWindow();
  });
};

const appWindowOptions: BrowserWindowConstructorOptions = {
  width: 1440,
  height: 960,
  minWidth: 1100,
  minHeight: 720,
  title: appName,
  titleBarStyle: process.platform === "darwin" ? "hidden" : "default",
  trafficLightPosition:
    process.platform === "darwin" ? { x: 14, y: 2 } : undefined,
  backgroundColor: "#f3f2ec",
  show: false,
  webPreferences: {
    preload: desktopPaths.preload,
    contextIsolation: true,
    backgroundThrottling: false,
    nodeIntegration: false,
    sandbox: true,
  },
};

/**
 * What every SERLP window gets: the main one and the ones SERLP pages open in
 * a new tab (POS, the orders pipeline). They stay on the SERLP site, get the
 * desktop styles, and show the offline page when the site can't be reached.
 */
const setUpAppWindow = (window: BrowserWindow) => {
  window.once("ready-to-show", () => {
    window.show();
    sendFullscreenStatus(window);
  });

  window.on("enter-full-screen", () => {
    sendFullscreenStatus(window);
  });

  window.on("leave-full-screen", () => {
    sendFullscreenStatus(window);
  });

  // A SERLP page opened in a new tab gets its own app window; any other
  // address opens in the browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedAppNavigation(url, appOrigin)) {
      openAppWindow(toAppPageUrl(url), window);
    } else {
      void openExternalUrl(url);
    }

    return { action: "deny" };
  });

  window.webContents.on("will-navigate", event => {
    const targetUrl = event.url;

    if (isAllowedAppNavigation(targetUrl, appOrigin)) {
      return;
    }

    event.preventDefault();
    void openExternalUrl(targetUrl);
  });

  // Every page load (first open, reloads, the offline page) gets the desktop styles.
  window.webContents.on("dom-ready", () => {
    void injectDesktopStyles(window);
  });

  // No connection or the site is down: show a local page that retries.
  window.webContents.on(
    "did-fail-load",
    (_event, errorCode, _errorDescription, validatedUrl, isMainFrame) => {
      if (!isMainFrame || errorCode === ABORTED_LOAD_ERROR_CODE) {
        return;
      }

      // Only the app's own addresses fall back; never the local offline page.
      if (!isAllowedAppNavigation(validatedUrl, appOrigin)) {
        return;
      }

      showOfflinePage(window, validatedUrl);
    }
  );
};

// Offset from the window that opened it, so the new window is visibly new.
const NEW_WINDOW_OFFSET = 32;

/** A second SERLP window, e.g. POS or the orders pipeline opened from the sidebar. */
const openAppWindow = (url: string, opener: BrowserWindow) => {
  const openerBounds = opener.getBounds();
  const appWindow = new BrowserWindow({
    ...appWindowOptions,
    x: openerBounds.x + NEW_WINDOW_OFFSET,
    y: openerBounds.y + NEW_WINDOW_OFFSET,
  });

  setUpAppWindow(appWindow);
  appWindow.loadURL(url).catch(() => {
    // did-fail-load has already shown the offline page.
  });
};

const createMainWindow = async () => {
  mainWindow = new BrowserWindow(appWindowOptions);
  setUpAppWindow(mainWindow);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // Closing the main window keeps SERLP running in the tray.
  mainWindow.on("close", event => {
    if (isQuitting) {
      return;
    }

    event.preventDefault();
    mainWindow?.hide();
    isMainWindowClosed = true;
  });

  // Shown some other way (a notification click opens its own page): not closed any more.
  mainWindow.on("show", () => {
    isMainWindowClosed = false;
  });

  if (isDevelopment) {
    mainWindow.webContents.openDevTools({ mode: "detach" });
  }

  try {
    await mainWindow.loadURL(getStartUrl());
  } catch {
    // did-fail-load has already shown the offline page.
  }
};

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    reopenMainWindow();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId(desktopSettings.appId);
    restrictDesktopPermissions(appOrigin);
    registerDesktopIpcHandlers({
      appOrigin,
      restartToUpdate: () => {
        isQuitting = true;
        restartToUpdate();
      },
      showNotification: payload => {
        return showDesktopNotification({
          payload,
          window: mainWindow,
        });
      },
    });
    configureAutoUpdater(sendUpdateStatus);
    refreshMenus();
    await createMainWindow();
    createTray();
    await checkForUpdates(isDevelopment, sendUpdateStatus);

    updateCheckTimer = setInterval(() => {
      void checkForUpdates(isDevelopment, sendUpdateStatus);
    }, desktopUpdateCheckIntervalMs);
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
      return;
    }

    reopenMainWindow();
  });
}

app.on("before-quit", () => {
  isQuitting = true;
  closeDesktopNotifications();

  if (updateCheckTimer) {
    clearInterval(updateCheckTimer);
  }
});
