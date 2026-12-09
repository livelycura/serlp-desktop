import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app } from "electron";
import type { DesktopSettings, DesktopStartScreen } from "./interfaces.js";

const electronFilePath = fileURLToPath(import.meta.url);
const electronDirectoryPath = path.dirname(electronFilePath);

/** Production build: the live SERLP web app. */
const productionDesktopSettings: DesktopSettings = {
  appId: "com.livelycura.serlp.desktop",
  appUrl: "https://app.serlp.com",
};

export const desktopIpcChannels = {
  fullscreen: "desktop:fullscreen",
  getAppInfo: "desktop:get-app-info",
  notificationOpen: "desktop:notification-open",
  restartToUpdate: "desktop:restart-to-update",
  showNotification: "desktop:show-notification",
  update: "desktop:update",
};

export const desktopUpdateCheckIntervalMs = 4 * 60 * 60 * 1000;

/** Where the installers of each release are downloaded from. */
export const desktopReleaseDownloadUrl =
  "https://github.com/livelycura/serlp-desktop/releases/download";

/** Permissions the SERLP web app may ask for; anything else is refused. */
export const desktopAllowedPermissions = new Set<string>([
  "clipboard-read",
  "clipboard-sanitized-write",
  "fullscreen",
  "geolocation",
  "notifications",
]);

export const desktopUserSettingsFileName = "desktop-settings.json";

export const defaultStartScreenId = "home";

/**
 * The Start Screen menu, one group per section. Paths are the web app's routes
 * (routeEndpoints in livelycura-pharmacy-portal src/constants); a screen someone
 * can't use shows the web app's own no-access page, as in the browser.
 */
export const desktopStartScreenGroups: DesktopStartScreen[][] = [
  [
    { id: defaultStartScreenId, label: "Home", path: "/" },
    { id: "dashboard", label: "Dashboard", path: "/dashboard" },
  ],
  [
    { id: "sale-pos", label: "Sale POS", path: "/selling/pos-terminal/sale" },
    {
      id: "order-pos",
      label: "Order POS",
      path: "/selling/pos-terminal/order",
    },
    {
      id: "order-pipeline",
      label: "Order Pipeline",
      path: "/selling/orders/pipeline",
    },
  ],
  [
    { id: "selling", label: "Selling", path: "/selling" },
    { id: "inventory", label: "Inventory", path: "/inventory" },
    { id: "buying", label: "Buying", path: "/buying" },
    { id: "accounting", label: "Accounting", path: "/accounting" },
    { id: "crm", label: "CRM", path: "/crm" },
    { id: "hrm", label: "HRM", path: "/hrm" },
    { id: "call-center", label: "Call Center", path: "/call-center" },
    { id: "reports", label: "Reports", path: "/reports" },
    { id: "agent", label: "SERLP AI", path: "/agent" },
  ],
];

// The web app's own dev server (`yarn dev` in livelycura-pharmacy-portal).
const defaultDevServerUrl = "http://localhost:5173";

/** Development opens the web app running on this computer. */
export const getDesktopDevServerUrl = () => {
  return process.env.DESKTOP_DEV_SERVER_URL || defaultDevServerUrl;
};

const isHttpsUrl = (value: unknown): value is string => {
  if (typeof value !== "string") {
    return false;
  }

  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

const isNonEmptyString = (value: unknown): value is string => {
  return typeof value === "string" && Boolean(value.trim());
};

const readPackagedSettings = () => {
  try {
    const packageJsonPath = path.join(app.getAppPath(), "package.json");
    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));

    return packageJson?.serlpDesktop ?? {};
  } catch {
    return {};
  }
};

/** Reads the build's settings, falling back to production for anything unset. */
export const readDesktopSettings = (): DesktopSettings => {
  const packaged = readPackagedSettings();

  return {
    appId: isNonEmptyString(packaged.appId)
      ? packaged.appId
      : productionDesktopSettings.appId,
    appUrl: isHttpsUrl(packaged.appUrl)
      ? packaged.appUrl
      : productionDesktopSettings.appUrl,
  };
};

export const desktopPaths = {
  preload: path.join(electronDirectoryPath, "preload.cjs"),
  desktopStyles: path.join(electronDirectoryPath, "desktop.css"),
  offlinePage: path.join(electronDirectoryPath, "offline.html"),
  // Windows: the coloured SERLP icon, readable on light and dark taskbars
  // (tray@1.25x.png and the others serve scaled displays).
  // Mac: a black template image (the name says so) that macOS tints for the
  // menu bar; trayTemplate@2x.png is picked up for Retina screens.
  trayIcon: path.join(
    electronDirectoryPath,
    "tray",
    process.platform === "win32" ? "tray.png" : "trayTemplate.png"
  ),
};

/** Wait after the window is closed before an update restarts SERLP. */
export const desktopBackgroundUpdateDelayMs = 60 * 1000;
