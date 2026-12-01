import { contextBridge, ipcRenderer } from "electron";
import type {
  DesktopNotificationOpenListener,
  DesktopNotificationPayload,
} from "./interfaces.js";

type DesktopUpdateStatus =
  | "checking"
  | "available"
  | "not-available"
  | "download-progress"
  | "downloaded"
  | "error";

type DesktopUpdateEvent = {
  status: DesktopUpdateStatus;
  details?: Record<string, unknown>;
};

type DesktopUpdateListener = (event: DesktopUpdateEvent) => void;
type DesktopFullscreenListener = (fullscreen: boolean) => void;
const fullscreenChannel = "desktop:fullscreen";
const notificationOpenChannel = "desktop:notification-open";
const showNotificationChannel = "desktop:show-notification";
const updateChannel = "desktop:update";

const setDesktopFullscreenState = (fullscreen: boolean) => {
  document.documentElement.dataset.desktopFullscreen = fullscreen
    ? "true"
    : "false";
  window.dispatchEvent(
    new CustomEvent("serlp-desktop-fullscreen-change", {
      detail: fullscreen,
    })
  );
};

const installDesktopShellMarkers = () => {
  document.documentElement.classList.add("serlp-desktop-app");
  document.documentElement.dataset.desktopPlatform = process.platform;
  document.documentElement.dataset.desktopFullscreen ||= "false";

  if (document.querySelector(".serlp-desktop-dragbar")) {
    return;
  }

  const dragBar = document.createElement("div");
  dragBar.className = "serlp-desktop-dragbar";
  dragBar.setAttribute("aria-hidden", "true");
  document.body.prepend(dragBar);
};

if (document.body) {
  installDesktopShellMarkers();
} else {
  window.addEventListener("DOMContentLoaded", installDesktopShellMarkers, {
    once: true,
  });
}

contextBridge.exposeInMainWorld("serlpDesktop", {
  getAppInfo: () => ipcRenderer.invoke("desktop:get-app-info"),
  restartToUpdate: () => ipcRenderer.invoke("desktop:restart-to-update"),
  showNotification: (payload: DesktopNotificationPayload) =>
    ipcRenderer.invoke(showNotificationChannel, payload),
  onNotificationOpen: (listener: DesktopNotificationOpenListener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      notificationId: string
    ) => {
      listener(notificationId);
    };

    ipcRenderer.on(notificationOpenChannel, handler);

    return () => {
      ipcRenderer.removeListener(notificationOpenChannel, handler);
    };
  },
  onFullscreenChange: (listener: DesktopFullscreenListener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      fullscreen: boolean
    ) => {
      setDesktopFullscreenState(fullscreen);
      listener(fullscreen);
    };

    ipcRenderer.on(fullscreenChannel, handler);

    return () => {
      ipcRenderer.removeListener(fullscreenChannel, handler);
    };
  },
  onUpdate: (listener: DesktopUpdateListener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      event: DesktopUpdateEvent
    ) => {
      listener(event);
    };

    ipcRenderer.on(updateChannel, handler);

    return () => {
      ipcRenderer.removeListener(updateChannel, handler);
    };
  },
});
