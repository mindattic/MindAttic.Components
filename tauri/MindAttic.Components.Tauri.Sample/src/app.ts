import { defineApp } from "@mindattic/electron-shell";
import { ShellPage } from "./ShellPage";

/** The Sample: one page, and whatever the kit's Shell brings by itself. */
export const app = defineApp({
  name: "MindAttic Tauri Sample",
  about: { description: "The Tauri kit's own app: what its shell reports, and each ShellApi member to try." },
  pages: [{ id: "shell", title: "Shell", icon: "⌂", path: "/", order: 0, component: ShellPage }],
});
