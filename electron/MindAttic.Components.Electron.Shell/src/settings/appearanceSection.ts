import { themes } from "@mindattic/electron-tokens";
import { openPalette } from "../commands/PaletteHost.js";
import { definePlugin } from "../contributions.js";
import { setThemeChoice, themeChoice } from "./restoreTheme.js";
import { AppearanceSettings } from "./ThemePicker.js";

/** Opens a quick pick of System and every theme; the chosen one applies live and is saved. */
export function changeTheme(): void {
  openPalette({
    placeholder: "Select a theme",
    recent: [themeChoice()],
    items: [
      {
        id: "system",
        title: "System",
        run: () => {
          setThemeChoice("system");
        },
      },
      ...themes.map((theme) => ({
        id: theme.name,
        title: theme.label,
        group: theme.kind === "light" ? "Light themes" : "Dark themes",
        run: () => {
          setThemeChoice(theme.name);
        },
      })),
    ],
  });
}

/** The built-in Settings > Appearance section with the ThemePicker, and the "Change Theme" command. */
export const appearancePlugin = definePlugin({
  name: "@mindattic/electron-shell appearance",
  settings: [{ id: "appearance", title: "Appearance", order: -1000, component: AppearanceSettings }],
  commands: [{ id: "shell.changeTheme", title: "Change Theme", category: "Preferences", run: changeTheme }],
});
