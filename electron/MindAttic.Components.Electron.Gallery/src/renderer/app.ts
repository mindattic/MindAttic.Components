import { clearNotifications, notify } from "@mindattic/electron-react/rich";
import { defineApp } from "@mindattic/electron-shell";
import { compareThemesSetting } from "./gallery";
import { buttonsPage } from "./pages/Buttons";
import { chartsPage } from "./pages/Charts";
import { dockingPage } from "./pages/Docking";
import { gridsPage } from "./pages/Grids";
import { Home } from "./pages/Home";
import { inputsPage } from "./pages/Inputs";
import { layoutPage } from "./pages/Layout";
import { markdownPage } from "./pages/Markdown";
import { navigationPage } from "./pages/Navigation";
import { notificationsPage } from "./pages/Notifications";
import { overlaysPage } from "./pages/Overlays";
import { terminalPage } from "./pages/Terminal";

/** The Gallery: every page, command and settings section it contributes to the kit's Shell. */
export const app = defineApp({
  name: "MindAttic Gallery",
  about: { description: "Every MindAttic Electron kit control in every state and theme." },
  pages: [
    { id: "home", title: "Home", icon: "⌂", path: "/", order: 0, component: Home },
    buttonsPage,
    inputsPage,
    navigationPage,
    layoutPage,
    overlaysPage,
    markdownPage,
    terminalPage,
    chartsPage,
    notificationsPage,
    gridsPage,
    dockingPage,
  ],
  commands: [
    {
      id: "gallery.notify",
      title: "Send a test notification",
      category: "Gallery",
      accelerator: "CmdOrCtrl+Alt+N",
      run: () => {
        notify({ title: "Gallery", message: "A test notification from the command palette.", source: "Gallery" });
      },
    },
    { id: "gallery.clearNotifications", title: "Clear notifications", category: "Gallery", run: clearNotifications },
  ],
  settings: [
    {
      id: "gallery",
      title: "Gallery",
      description: "How the control pages show their states.",
      fields: [
        {
          key: compareThemesSetting,
          type: "boolean",
          label: "Dark and light side by side",
          description: "Show each state in the dark and the light theme at once, whatever the app's theme.",
          default: false,
        },
      ],
    },
  ],
});
