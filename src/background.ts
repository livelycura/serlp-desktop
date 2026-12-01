import {
  app,
  type BrowserWindow,
  dialog,
  type MessageBoxOptions,
  Notification,
} from "electron";
import {
  readDesktopUserSettings,
  saveDesktopUserSettings,
} from "./settings.js";

// SERLP keeps running when its window is closed, so new orders still pop up.
// Only Quit stops it.

const isWindows = process.platform === "win32";

// Kept so the notice isn't garbage-collected before someone clicks it.
let stillRunningNotification: Notification | null = null;
let isAskingToQuit = false;

const getStillRunningBody = () => {
  if (isWindows) {
    return `New orders still pop up here. To open or quit ${app.name}, use its icon by the clock (it may be under the ^ arrow).`;
  }

  return `New orders still pop up here. To open or quit ${app.name}, use its icon in the menu bar.`;
};

/**
 * The first time the window is closed, says SERLP is still running and where
 * to find it: people expect closing a window to stop an app.
 */
export const showStillRunningNotice = (onClick: () => void) => {
  if (
    !Notification.isSupported() ||
    readDesktopUserSettings().stillRunningNoticeShown
  ) {
    return;
  }

  saveDesktopUserSettings({ stillRunningNoticeShown: true });
  const notification = new Notification({
    title: `${app.name} is still running`,
    body: getStillRunningBody(),
    silent: true,
  });
  stillRunningNotification = notification;

  const release = () => {
    if (stillRunningNotification === notification) {
      stillRunningNotification = null;
    }
  };

  notification.once("click", () => {
    release();
    onClick();
  });
  notification.once("close", release);
  notification.once("failed", release);
  notification.show();
};

/**
 * Asks before quitting from the menu or the tray: a quit SERLP can't tell
 * anyone about new orders. True when the person chose Quit.
 */
export const confirmQuit = async (window: BrowserWindow | null) => {
  if (isAskingToQuit) {
    return false;
  }

  const options: MessageBoxOptions = {
    type: "question",
    buttons: ["Quit", "Keep Running"],
    defaultId: 0,
    cancelId: 1,
    // Windows shows plain buttons, not the large command-link style.
    noLink: true,
    title: app.name,
    message: `Quit ${app.name}?`,
    detail: `You won't get new orders until you open ${app.name} again. To keep getting them, close the window instead.`,
  };

  isAskingToQuit = true;

  try {
    if (window?.isVisible()) {
      const { response } = await dialog.showMessageBox(window, options);
      return response === 0;
    }

    // From the tray with every window closed: bring SERLP forward so the
    // question doesn't open behind other apps (a menu bar click on a Mac
    // doesn't).
    app.focus({ steal: true });
    const { response } = await dialog.showMessageBox(options);
    return response === 0;
  } finally {
    isAskingToQuit = false;
  }
};
