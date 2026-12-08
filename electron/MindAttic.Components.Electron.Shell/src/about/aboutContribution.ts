import { definePlugin } from "../contributions.js";
import { navigateTo } from "../routing/navigate.js";
import { AboutPage } from "./AboutPage.js";

/** Opens the About page. */
export function openAbout(): void {
  navigateTo("/about");
}

/** The Shell's About page, its "About" command and a Help menu holding it; defineApp adds them after the app's plugins. */
export const aboutPlugin = definePlugin({
  name: "@mindattic/electron-shell about",
  pages: [{ id: "shell.about", title: "About", path: "/about", sidebar: false, component: AboutPage }],
  commands: [{ id: "shell.about", title: "About", category: "Help", run: openAbout }],
  menus: [
    { id: "shell.help", order: 10000, item: { label: "Help", submenu: [] } },
    { id: "shell.help.about", parent: "shell.help", item: { id: "shell.about" } },
  ],
});
