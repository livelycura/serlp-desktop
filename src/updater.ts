import { execFile } from "node:child_process";
import path from "node:path";
import { Notification, app, shell } from "electron";
import electronUpdater from "electron-updater";
import { desktopReleaseDownloadUrl } from "./config.js";

const getAutoUpdater = () => electronUpdater.autoUpdater;

/**
 * Whether this copy can install its own updates. A Mac copy needs an Apple
 * (Developer ID) signature for that: macOS's updater refuses updates for an
 * app signed only ad hoc, which is how SERLP ships for Mac while it has no
 * Apple certificate. Windows always can.
 */
const canInstallUpdates = (): Promise<boolean> => {
  if (process.platform !== "darwin" || !app.isPackaged) {
    return Promise.resolve(true);
  }

  // .../SERLP.app/Contents/MacOS/SERLP -> .../SERLP.app
  const bundlePath = path.resolve(app.getPath("exe"), "../../..");
  return new Promise(resolve => {
    execFile("codesign", ["-dv", bundlePath], (error, _stdout, stderr) => {
      const details = String(stderr);
      resolve(
        !error &&
          !details.includes("Signature=adhoc") &&
          /TeamIdentifier=(?!not set)\S+/.test(details)
      );
    });
  });
};

/** The Mac installer of a release, for this copy's chip (Apple or Intel). */
const getMacInstallerUrl = (version: string) => {
  const artifactName = app.getName().replace(/ /g, "-");
  return `${desktopReleaseDownloadUrl}/v${version}/${artifactName}-mac-${process.arch}.dmg`;
};

const notifiedVersions = new Set<string>();

/**
 * Tells a Mac copy that can't update itself that a new version is out, once
 * per version while it runs; a click downloads the installer.
 */
const announceManualUpdate = (version: string) => {
  if (notifiedVersions.has(version) || !Notification.isSupported()) {
    return;
  }

  notifiedVersions.add(version);
  const notification = new Notification({
    title: `SERLP ${version} is available`,
    body: "Click to download it, then drag SERLP into Applications.",
  });
  notification.once("click", () => {
    void shell.openExternal(getMacInstallerUrl(version));
  });
  notification.show();
};

export type DesktopUpdateStatus =
  | "checking"
  | "available"
  | "not-available"
  | "download-progress"
  | "downloaded"
  | "error";

type SendUpdateStatus = (
  status: DesktopUpdateStatus,
  details?: Record<string, unknown>
) => void;

export const configureAutoUpdater = async (
  sendUpdateStatus: SendUpdateStatus,
  onUpdateDownloaded: () => void
) => {
  const autoUpdater = getAutoUpdater();
  const installsUpdates = await canInstallUpdates();

  // A copy that can't install updates only checks for them and says so:
  // downloading one would end in an install that fails, or in a background
  // restart that never comes back.
  autoUpdater.autoDownload = installsUpdates;
  autoUpdater.autoInstallOnAppQuit = installsUpdates;

  autoUpdater.on("checking-for-update", () => {
    sendUpdateStatus("checking");
  });

  autoUpdater.on("update-available", info => {
    sendUpdateStatus("available", { version: info.version });
    if (!installsUpdates) {
      announceManualUpdate(info.version);
    }
  });

  autoUpdater.on("update-not-available", info => {
    sendUpdateStatus("not-available", { version: info.version });
  });

  autoUpdater.on("download-progress", progress => {
    sendUpdateStatus("download-progress", {
      percent: progress.percent,
      transferred: progress.transferred,
      total: progress.total,
      bytesPerSecond: progress.bytesPerSecond,
    });
  });

  autoUpdater.on("update-downloaded", info => {
    sendUpdateStatus("downloaded", { version: info.version });
    onUpdateDownloaded();
  });

  autoUpdater.on("error", error => {
    sendUpdateStatus("error", { message: error.message });
  });
};

export const checkForUpdates = async (
  isDevelopment: boolean,
  sendUpdateStatus: SendUpdateStatus
) => {
  if (isDevelopment) {
    return;
  }

  try {
    await getAutoUpdater().checkForUpdates();
  } catch (error) {
    sendUpdateStatus("error", {
      message:
        error instanceof Error ? error.message : "Failed to check for updates",
    });
  }
};

export const restartToUpdate = () => {
  getAutoUpdater().quitAndInstall(false, true);
};

/**
 * Installs the downloaded update and opens SERLP again, with no installer
 * window on Windows. For a SERLP running in the background, which otherwise
 * never quits and so never installs its updates.
 */
export const installUpdateInBackground = () => {
  getAutoUpdater().quitAndInstall(true, true);
};
