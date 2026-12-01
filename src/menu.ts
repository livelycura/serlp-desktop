import { app, Menu, type MenuItemConstructorOptions } from "electron";
import { desktopStartScreenGroups } from "./config.js";
import type { DesktopSettingsMenuArgs } from "./interfaces.js";
import {
  isOpenAtLogin,
  readDesktopUserSettings,
  saveDesktopUserSettings,
  setOpenAtLogin,
} from "./settings.js";

const isMac = process.platform === "darwin";

/**
 * The desktop settings, shown in the app menu (SERLP on Mac, File on Windows)
 * and the tray menu: open SERLP when the computer starts, and which screen it
 * opens on.
 */
const buildSettingsMenuItems = (
  args: DesktopSettingsMenuArgs
): MenuItemConstructorOptions[] => {
  const { startScreenId } = readDesktopUserSettings();

  const startScreenItems = desktopStartScreenGroups.flatMap(
    (group, groupIndex): MenuItemConstructorOptions[] => [
      ...(groupIndex > 0 ? [{ type: "separator" as const }] : []),
      ...group.map((screen): MenuItemConstructorOptions => ({
        label: screen.label,
        type: "radio",
        checked: screen.id === startScreenId,
        click: () => {
          saveDesktopUserSettings({ startScreenId: screen.id });
          args.onChange();
        },
      })),
    ]
  );

  return [
    {
      label: isMac ? "Open at Login" : "Open When Windows Starts",
      type: "checkbox",
      checked: isOpenAtLogin(),
      // A development build would register the Electron binary instead.
      enabled: app.isPackaged,
      click: item => {
        setOpenAtLogin(item.checked);
        args.onChange();
      },
    },
    {
      label: "Start Screen",
      submenu: [
        { label: "Opens when SERLP starts", enabled: false },
        { type: "separator" },
        ...startScreenItems,
      ],
    },
  ];
};

/** Quit asks first (see confirmQuit); closing the window keeps SERLP running. */
const buildQuitMenuItem = (
  args: DesktopSettingsMenuArgs
): MenuItemConstructorOptions => {
  return {
    label: `Quit ${app.name}`,
    accelerator: isMac ? "Command+Q" : undefined,
    click: args.onQuit,
  };
};

/** The menu bar: SERLP (Mac) or File (Windows) holds the settings. */
export const buildApplicationMenu = (args: DesktopSettingsMenuArgs) => {
  const settingsItems = buildSettingsMenuItems(args);
  const quitItem = buildQuitMenuItem(args);

  const template: MenuItemConstructorOptions[] = isMac
    ? [
        {
          label: app.name,
          submenu: [
            { role: "about" },
            { type: "separator" },
            ...settingsItems,
            { type: "separator" },
            { role: "services" },
            { type: "separator" },
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            quitItem,
          ],
        },
        { role: "fileMenu" },
        { role: "editMenu" },
        { role: "viewMenu" },
        { role: "windowMenu" },
      ]
    : [
        {
          label: "File",
          submenu: [...settingsItems, { type: "separator" }, quitItem],
        },
        { role: "editMenu" },
        { role: "viewMenu" },
        { role: "windowMenu" },
      ];

  return Menu.buildFromTemplate(template);
};

/** The tray icon's menu. */
export const buildTrayMenu = (
  args: DesktopSettingsMenuArgs & { onShow: () => void }
) => {
  return Menu.buildFromTemplate([
    { label: `Open ${app.name}`, click: args.onShow },
    { type: "separator" },
    ...buildSettingsMenuItems(args),
    { type: "separator" },
    buildQuitMenuItem(args),
  ]);
};
