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
    };
  } catch {
    return defaultUserSettings;
  }
};

export const saveDesktopUserSettings = (settings: DesktopUserSettings) => {
  try {
    const settingsPath = getUserSettingsPath();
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
};
