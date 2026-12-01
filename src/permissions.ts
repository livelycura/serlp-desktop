import { session } from "electron";
import { desktopAllowedPermissions } from "./config.js";
import { getUrlOrigin } from "./navigation.js";

/**
 * Electron grants every permission by default. Only the SERLP app may ask,
 * and only for what it uses (notifications, clipboard, location, fullscreen).
 */
export const restrictDesktopPermissions = (appOrigin: string) => {
  const isAllowed = (permission: string, requestingUrl: string) => {
    return (
      desktopAllowedPermissions.has(permission) &&
      getUrlOrigin(requestingUrl) === appOrigin
    );
  };

  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback, details) => {
      callback(isAllowed(permission, details.requestingUrl));
    }
  );

  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission, requestingOrigin) => {
      return isAllowed(permission, requestingOrigin);
    }
  );
};
