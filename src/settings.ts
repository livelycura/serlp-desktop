import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { app } from "electron";
import {
  defaultStartScreenId,
  desktopStartScreenGroups,
  desktopUserSettingsFileName,
} from "./config.js";
import type { DesktopStartScreen, DesktopUserSettings } from "./interfaces.js";

const defaultUserSettings: DesktopUserSettings = {
  startScreenId: defaultStartScreenId,
  openAtLoginDefaultApplied: false,
  stillRunningNoticeShown: false,
  backgroundRestartAt: null,
};

const getUserSettingsPath = () => {
  return path.join(app.getPath("userData"), desktopUserSettingsFileName);
};

const allStartScreens = desktopStartScreenGroups.flat();

/** The saved choices, or the defaults when nothing was saved (or it can't be read). */
export const readDesktopUserSettings = (): DesktopUserSettings => {
  try {
    const saved = JSON.parse(readFileSync(getUserSettingsPath(), "utf8"));

    return {
      startScreenId:
        typeof saved?.startScreenId === "string"
          ? saved.startScreenId
          : defaultUserSettings.startScreenId,
      openAtLoginDefaultApplied: saved?.openAtLoginDefaultApplied === true,
      stillRunningNoticeShown: saved?.stillRunningNoticeShown === true,
      backgroundRestartAt:
        typeof saved?.backgroundRestartAt === "number"
          ? saved.backgroundRestartAt
          : null,
    };
  } catch {
    return defaultUserSettings;
  }
};

/** Saves the given choices; the others stay as they were. */
export const saveDesktopUserSettings = (
  changes: Partial<DesktopUserSettings>
) => {
  try {
    const settingsPath = getUserSettingsPath();
    const settings = { ...readDesktopUserSettings(), ...changes };
    mkdirSync(path.dirname(settingsPath), { recursive: true });
    writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
  } catch (error) {
    console.error("Could not save the desktop settings", error);
  }
};

/** The start screen saved under this id, or Home when it no longer exists. */
export const findStartScreen = (startScreenId: string): DesktopStartScreen => {
  return (
    allStartScreens.find(screen => screen.id === startScreenId) ??
    allStartScreens[0]
  );
};

/** Whether the OS opens SERLP when the person signs in to the computer. */
export const isOpenAtLogin = () => {
  return app.getLoginItemSettings().openAtLogin;
};

export const setOpenAtLogin = (openAtLogin: boolean) => {
  app.setLoginItemSettings({ openAtLogin });
  saveDesktopUserSettings({ openAtLoginDefaultApplied: true });
};

/**
 * SERLP starts with the computer unless the person turns that off: new orders
 * only reach a SERLP that is running. Done once, so turning it off sticks.
 * A development build would register the Electron binary instead.
 */
export const applyOpenAtLoginDefault = () => {
  if (!app.isPackaged || readDesktopUserSettings().openAtLoginDefaultApplied) {
    return;
  }

  setOpenAtLogin(true);
};

// Long enough for the installer to finish and open SERLP again.
const BACKGROUND_RESTART_WINDOW_MS = 5 * 60 * 1000;

/** Marks that SERLP is about to restart into an update with its windows closed. */
export const markBackgroundRestart = () => {
  saveDesktopUserSettings({ backgroundRestartAt: Date.now() });
};

/**
 * True when this start is SERLP coming back from such a restart, so it stays
 * in the background. Read once per start: it clears the mark.
 */
export const takeBackgroundRestart = () => {
  const { backgroundRestartAt } = readDesktopUserSettings();
  if (backgroundRestartAt === null) {
    return false;
  }

  saveDesktopUserSettings({ backgroundRestartAt: null });
  const elapsedMs = Date.now() - backgroundRestartAt;
  return elapsedMs >= 0 && elapsedMs < BACKGROUND_RESTART_WINDOW_MS;
};
