import { defineApp } from "@mindattic/electron-shell";
import { Home } from "./pages/Home";

/** The Gallery: every page, command and settings section it contributes to the kit's Shell. */
export const app = defineApp({
  name: "MindAttic Gallery",
  about: { description: "Every MindAttic Electron kit control in every state and theme." },
  pages: [{ id: "home", title: "Home", icon: "⌂", path: "/", component: Home }],
});
