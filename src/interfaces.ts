import type { BrowserWindow } from "electron";

export type DesktopNotificationAlertStyle = "ATTENTION" | "STANDARD";

export interface DesktopNotificationPayload {
  alertStyle: DesktopNotificationAlertStyle;
  body: string;
  id: string;
  title: string;
}

export type DesktopNotificationOpenListener = (notificationId: string) => void;

/**
 * What a desktop build opens and how Windows names it. The production values
 * live in config.ts; a build config can override them through electron-builder
 * `extraMetadata.serlpDesktop` (the Preview build points at staging).
 */
export interface DesktopSettings {
  appId: string;
  appUrl: string;
}

/** A screen SERLP can open on at launch (the Start Screen menu). */
export interface DesktopStartScreen {
  id: string;
  label: string;
  /** The web app's route (routeEndpoints in src/constants). */
  path: string;
}

/** Choices saved on this computer (desktop-settings.json in the app's folder). */
export interface DesktopUserSettings {
  startScreenId: string;
}

export interface DesktopSettingsMenuArgs {
  /** Called after a setting changes, so the menus can show it. */
  onChange: () => void;
}

export interface RegisterDesktopIpcHandlersArgs {
  appOrigin: string;
  restartToUpdate: () => void;
  showNotification: (
    payload: DesktopNotificationPayload
  ) => Promise<boolean> | boolean;
}

export interface ShowDesktopNotificationArgs {
  payload: DesktopNotificationPayload;
  window: BrowserWindow | null;
}
