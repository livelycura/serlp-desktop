import electronUpdater from "electron-updater";

const getAutoUpdater = () => electronUpdater.autoUpdater;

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

export const configureAutoUpdater = (
  sendUpdateStatus: SendUpdateStatus,
  onUpdateDownloaded: () => void
) => {
  const autoUpdater = getAutoUpdater();

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("checking-for-update", () => {
    sendUpdateStatus("checking");
  });

  autoUpdater.on("update-available", info => {
    sendUpdateStatus("available", { version: info.version });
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
