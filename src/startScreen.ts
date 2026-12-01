import { findStartScreen, readDesktopUserSettings } from "./settings.js";

/** The route of the screen chosen under Start Screen (Home by default). */
export const getStartScreenPath = () => {
  return findStartScreen(readDesktopUserSettings().startScreenId).path;
};
