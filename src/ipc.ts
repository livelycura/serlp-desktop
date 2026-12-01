import { app, BrowserWindow, ipcMain } from "electron";
import { desktopIpcChannels } from "./config.js";
import { RegisterDesktopIpcHandlersArgs } from "./interfaces.js";
import { getUrlOrigin } from "./navigation.js";
import { parseDesktopNotificationPayload } from "./notifications.js";

const assertTrustedSender = (
  event: Electron.IpcMainInvokeEvent,
  args: RegisterDesktopIpcHandlersArgs
) => {
  // Any SERLP window (the main one, POS, the orders pipeline), top frame only.
  const window = BrowserWindow.fromWebContents(event.sender);
  const frame = event.senderFrame;
  const trusted =
    window &&
    frame &&
    frame === event.sender.mainFrame &&
    getUrlOrigin(frame.url) === args.appOrigin;

  if (!trusted) {
    throw new Error("Untrusted desktop IPC sender");
  }
};

export const registerDesktopIpcHandlers = (
  args: RegisterDesktopIpcHandlersArgs
) => {
  ipcMain.handle(desktopIpcChannels.getAppInfo, event => {
    assertTrustedSender(event, args);
    return {
      version: app.getVersion(),
      platform: process.platform,
      isPackaged: app.isPackaged,
    };
  });

  ipcMain.handle(desktopIpcChannels.restartToUpdate, event => {
    assertTrustedSender(event, args);
    args.restartToUpdate();
  });

  ipcMain.handle(
    desktopIpcChannels.showNotification,
    (event, unsafePayload: unknown) => {
      assertTrustedSender(event, args);
      const payload = parseDesktopNotificationPayload(unsafePayload);
      if (!payload) {
        return false;
      }

      return args.showNotification(payload);
    }
  );
};
