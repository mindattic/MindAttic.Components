import { clearNotifications, notify } from "@mindattic/electron-react/rich";
import { defineApp } from "@mindattic/electron-shell";
import { compareThemesSetting, lazyPage } from "./gallery";
import { Home } from "./pages/Home";

/** The Gallery: every page, command and settings section it contributes to the kit's Shell. */
export const app = defineApp({
  name: "MindAttic Gallery",
  about: { description: "Every MindAttic Electron kit control in every state and theme." },
  pages: [
    { id: "home", title: "Home", icon: "⌂", path: "/", order: 0, component: Home },
    lazyPage({ id: "buttons", title: "Buttons", icon: "", order: 10, load: () => import("./pages/Buttons") }),
    lazyPage({ id: "inputs", title: "Inputs", icon: "", order: 20, load: () => import("./pages/Inputs") }),
    lazyPage({ id: "navigation", title: "Navigation", icon: "", order: 30, load: () => import("./pages/Navigation") }),
    lazyPage({ id: "layout", title: "Layout", icon: "", order: 40, load: () => import("./pages/Layout") }),
    lazyPage({ id: "overlays", title: "Overlays", icon: "", order: 50, load: () => import("./pages/Overlays") }),
    lazyPage({ id: "markdown", title: "Markdown", icon: "", order: 60, load: () => import("./pages/Markdown") }),
    lazyPage({ id: "terminal", title: "Terminal", icon: "", order: 70, load: () => import("./pages/Terminal") }),
    lazyPage({ id: "charts", title: "Charts", icon: "", order: 80, load: () => import("./pages/Charts") }),
    lazyPage({
      id: "notifications",
      title: "Notifications",
      icon: "",
      order: 90,
      load: () => import("./pages/Notifications"),
    }),
    lazyPage({ id: "grids", title: "Grids", icon: "", order: 100, load: () => import("./pages/Grids") }),
    lazyPage({ id: "docking", title: "Docking", icon: "", order: 110, load: () => import("./pages/Docking") }),
    lazyPage({ id: "viewport-3d", title: "3D", icon: "\uE809", order: 115, load: () => import("./pages/Viewport3D") }),
    lazyPage({ id: "browser", title: "Browser", icon: "\uE774", order: 117, load: () => import("./pages/Browser") }),
    lazyPage({ id: "media", title: "Media", icon: "\uE714", order: 118, load: () => import("./pages/Media") }),
    lazyPage({ id: "stable-ids", title: "Stable ids", icon: "\uE9D5", order: 120, load: () => import("./pages/StableIds") }),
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
