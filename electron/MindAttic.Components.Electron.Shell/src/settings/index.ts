import { definePlugin } from "../contributions.js";
import { navigateTo } from "../routing/navigate.js";
import { SettingsPage } from "./SettingsPage.js";

/** Segoe Fluent Icons Settings. */
const GEAR = "";

/** Opens the Settings page, optionally at one section. */
export function openSettings(section?: string): void {
  navigateTo({ path: "/settings", query: section ? { section } : {} });
}

/** The Shell's Settings page and its "Open Settings" command (CmdOrCtrl+,); defineApp adds them after the app's plugins. */
export const settingsPlugin = definePlugin({
  name: "@mindattic/electron-shell settings",
  pages: [
    { id: "shell.settings", title: "Settings", icon: GEAR, path: "/settings", order: 10000, component: SettingsPage },
  ],
  commands: [
    {
      id: "shell.openSettings",
      title: "Open Settings",
      category: "Preferences",
      accelerator: "CmdOrCtrl+,",
      run: () => {
        openSettings();
      },
    },
  ],
});

export { SettingsPage, settingsSectionId } from "./SettingsPage.js";
export { SettingFieldRow } from "./fieldRenderers.js";
export { useSetting } from "./useSetting.js";
export { ThemePicker, AppearanceSettings, type ThemePickerProps } from "./ThemePicker.js";
export { appearancePlugin, changeTheme } from "./appearanceSection.js";
export { restoreTheme, savedTheme, setThemeChoice, themeChoice, useThemeChoice } from "./restoreTheme.js";
export {
  settingsStore,
  settingFields,
  validateSetting,
  SettingsError,
  type SettingsStore,
  type SettingsStorage,
  type SettingField,
  type StringField,
  type TextField,
  type NumberField,
  type BooleanField,
  type EnumField,
  type PathField,
  type CustomField,
  type CustomFieldProps,
  type RegisteredField,
} from "./settingsStore.js";
