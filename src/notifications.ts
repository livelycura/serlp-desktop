import { Notification } from "electron";
import { desktopIpcChannels } from "./config.js";
import {
  DesktopNotificationPayload,
  ShowDesktopNotificationArgs,
} from "./interfaces.js";

const MAX_ACTIVE_NOTIFICATIONS = 100;
const activeNotifications = new Map<string, Notification>();

const needsAttention = (payload: DesktopNotificationPayload) => {
  return payload.alertStyle === "ATTENTION";
};

const isAlertStyle = (value: unknown) => {
  return value === "ATTENTION" || value === "STANDARD";
};

const isNonEmptyString = (value: unknown, maxLength: number) => {
  return (
    typeof value === "string" &&
    Boolean(value.trim()) &&
    value.length <= maxLength
  );
};

export const parseDesktopNotificationPayload = (
  value: unknown
): DesktopNotificationPayload | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const payload = value as DesktopNotificationPayload;
  if (!isNonEmptyString(payload.id, 128)) {
    return null;
  }

  if (!isNonEmptyString(payload.title, 160)) {
    return null;
  }

  if (!isNonEmptyString(payload.body, 500)) {
    return null;
  }

  if (!isAlertStyle(payload.alertStyle)) {
    return null;
  }

  return {
    alertStyle: payload.alertStyle,
    body: payload.body.trim(),
    id: payload.id.trim(),
    title: payload.title.trim(),
  };
};

export const restoreDesktopWindow = (window: Electron.BrowserWindow | null) => {
  if (!window) {
    return;
  }

  if (window.isMinimized()) {
    window.restore();
  }

  window.show();
  window.focus();
};

export const showDesktopNotification = (args: ShowDesktopNotificationArgs) => {
  if (!Notification.isSupported()) {
    return false;
  }

  if (activeNotifications.has(args.payload.id)) {
    return true;
  }

  if (activeNotifications.size >= MAX_ACTIVE_NOTIFICATIONS) {
    const oldestId = activeNotifications.keys().next().value;
    if (typeof oldestId === "string") {
      activeNotifications.get(oldestId)?.close();
      activeNotifications.delete(oldestId);
    }
  }

  const notification = new Notification({
    body: args.payload.body,
    id: args.payload.id,
    silent: true,
    // Windows: a new order stays on screen until someone opens or dismisses
    // it, instead of sliding away into the notification centre.
    timeoutType: needsAttention(args.payload) ? "never" : "default",
    title: args.payload.title,
  });
  activeNotifications.set(args.payload.id, notification);

  const releaseNotification = () => {
    if (activeNotifications.get(args.payload.id) === notification) {
      activeNotifications.delete(args.payload.id);
    }
  };

  notification.once("click", () => {
    releaseNotification();
    restoreDesktopWindow(args.window);
    args.window?.webContents.send(
      desktopIpcChannels.notificationOpen,
      args.payload.id
    );
  });
  notification.once("close", releaseNotification);
  notification.once("failed", releaseNotification);
  notification.show();
  return true;
};

export const closeDesktopNotifications = () => {
  activeNotifications.forEach(notification => notification.close());
  activeNotifications.clear();
};
