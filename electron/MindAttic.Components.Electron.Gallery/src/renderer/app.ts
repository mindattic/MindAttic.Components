import { defineApp } from "@mindattic/electron-shell";
import { buttonsPage } from "./pages/Buttons";
import { Home } from "./pages/Home";
import { inputsPage } from "./pages/Inputs";
import { layoutPage } from "./pages/Layout";
import { navigationPage } from "./pages/Navigation";
import { overlaysPage } from "./pages/Overlays";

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
  ],
});
