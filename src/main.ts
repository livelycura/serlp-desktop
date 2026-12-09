import { readFile } from "node:fs/promises";
import {
  app,
  BrowserWindow,
  type BrowserWindowConstructorOptions,
  Menu,
  nativeImage,
  Tray,
} from "electron";
import { confirmQuit, showStillRunningNotice } from "./background.js";
import {
  desktopBackgroundUpdateDelayMs,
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
import {
  applyOpenAtLoginDefault,
  markBackgroundRestart,
  takeBackgroundRestart,
} from "./settings.js";
import { getStartScreenPath } from "./startScreen.js";
import {
  checkForUpdates,
  configureAutoUpdater,
  installUpdateInBackground,
  restartToUpdate,
  type DesktopUpdateStatus,
} from "./updater.js";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let updateCheckTimer: ReturnType<typeof setInterval> | null = null;
let isQuitting = false;
// The main window was closed (hidden to the tray), not just minimized.
let isMainWindowClosed = false;
let isUpdateDownloaded = false;
let backgroundUpdateTimer: ReturnType<typeof setTimeout> | null = null;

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

// Quit from the menu, Cmd+Q or the tray, after asking. The OS shutting down
// and updates quit without asking.
const quitApp = async () => {
  if (!(await confirmQuit(mainWindow))) {
    return;
  }

  isQuitting = true;
  app.quit();
};

/**
 * Every SERLP window is closed: nobody is in the middle of something. The main
 * window only hides when closed; the others (POS, the orders pipeline) are gone
 * once closed. Minimized or covered windows are still open (a Mac reports
 * those as not visible, so visibility can't tell).
 */
const areAllWindowsClosed = () => {
  return (
    isMainWindowClosed &&
    BrowserWindow.getAllWindows().every(window => {
      return window === mainWindow || window.isDestroyed();
    })
  );
};

const cancelBackgroundUpdate = () => {
  if (backgroundUpdateTimer) {
    clearTimeout(backgroundUpdateTimer);
    backgroundUpdateTimer = null;
  }
};

/**
 * SERLP running in the background never quits, so it would never install its
 * updates. Once an update has downloaded and every window has been closed for
 * a minute, it restarts into the update and stays in the background.
 */
const scheduleBackgroundUpdate = () => {
  if (!isUpdateDownloaded || backgroundUpdateTimer || !areAllWindowsClosed()) {
    return;
  }

  backgroundUpdateTimer = setTimeout(() => {
    backgroundUpdateTimer = null;

    if (!areAllWindowsClosed()) {
      return;
    }

    markBackgroundRestart();
    isQuitting = true;
    installUpdateInBackground();
  }, desktopBackgroundUpdateDelayMs);
};

// The menu bar and the tray menu, rebuilt after a setting changes so they show it.
const refreshMenus = () => {
  Menu.setApplicationMenu(
    buildApplicationMenu({
      onChange: refreshMenus,
      onQuit: () => void quitApp(),
    })
  );
  tray?.setContextMenu(
    buildTrayMenu({
      onChange: refreshMenus,
      onShow: reopenMainWindow,
      onQuit: () => void quitApp(),
    })
  );
};

const createTray = () => {
  if (tray) {
    return;
  }

  tray = new Tray(nativeImage.createFromPath(desktopPaths.trayIcon));
  tray.setToolTip(appName);
  refreshMenus();

  // Windows: a click opens SERLP and a right-click shows the menu. Mac: a
  // click shows the menu, as menu bar icons do.
  if (process.platform === "win32") {
    tray.on("click", () => {
      reopenMainWindow();
    });
  }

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
const setUpAppWindow = (window: BrowserWindow, showWhenReady = true) => {
  window.once("ready-to-show", () => {
    if (showWhenReady) {
      window.show();
    }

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
  // The last open SERLP window closing may let a waiting update install
  // (checked once Electron has let go of this window).
  appWindow.on("closed", () => {
    setImmediate(scheduleBackgroundUpdate);
  });
  appWindow.loadURL(url).catch(() => {
    // did-fail-load has already shown the offline page.
  });
};

/**
 * The main window. In the background (back from an update restart) it loads
 * but stays hidden, as if it had been closed.
 */
const createMainWindow = async (inBackground = false) => {
  mainWindow = new BrowserWindow(appWindowOptions);
  setUpAppWindow(mainWindow, !inBackground);
  isMainWindowClosed = inBackground;

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // Closing the main window keeps SERLP running in the tray, so new orders
  // still pop up. Only Quit stops it.
  mainWindow.on("close", event => {
    if (isQuitting) {
      return;
    }

    event.preventDefault();
    mainWindow?.hide();
    isMainWindowClosed = true;
    showStillRunningNotice(reopenMainWindow);
    scheduleBackgroundUpdate();
  });

  // Windows is signing out or shutting down: let the window close, or Windows
  // would report SERLP as stopping the shutdown.
  mainWindow.on("query-session-end", () => {
    isQuitting = true;
  });

  // Shown some other way (a notification click opens its own page): not closed any more.
  mainWindow.on("show", () => {
    isMainWindowClosed = false;
    cancelBackgroundUpdate();
  });

  if (isDevelopment && !inBackground) {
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
    await configureAutoUpdater(sendUpdateStatus, () => {
      isUpdateDownloaded = true;
      scheduleBackgroundUpdate();
    });
    applyOpenAtLoginDefault();
    refreshMenus();
    createTray();
    await createMainWindow(takeBackgroundRestart());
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
  cancelBackgroundUpdate();

  if (updateCheckTimer) {
    clearInterval(updateCheckTimer);
  }
});
