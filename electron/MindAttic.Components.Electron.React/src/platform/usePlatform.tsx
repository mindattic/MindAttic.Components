import type { MindatticApi } from "@mindattic/electron-bridge";
import { createContext, useContext, type ReactNode } from "react";
import { browserShell } from "./browserShell.js";
import { electronShell } from "./electronShell.js";
import type { ShellApi } from "./ShellApi.js";

let chosen: ShellApi | undefined;
let detected: { readonly source: MindatticApi | undefined; readonly shell: ShellApi } | undefined;

/**
 * The ShellApi for code outside React: the one setPlatform chose, else electronShell over the preload's
 * window.mindattic when the page has it, else browserShell.
 */
export function platform(): ShellApi {
  if (chosen) return chosen;
  const source = (globalThis as { mindattic?: MindatticApi }).mindattic;
  if (!detected || detected.source !== source) detected = { source, shell: source ? electronShell(source) : browserShell() };
  return detected.shell;
}

/** Replaces the detected ShellApi for the whole page (another shell, e.g. Tauri); undefined goes back to detecting. */
export function setPlatform(shell: ShellApi | undefined): void {
  chosen = shell;
}

export const PlatformContext = createContext<ShellApi | undefined>(undefined);

export interface PlatformProviderProps {
  readonly shell: ShellApi;
  readonly children?: ReactNode;
}

/** Gives the controls inside a ShellApi other than the page's (a test, a preview of another shell). */
export function PlatformProvider({ shell, children }: PlatformProviderProps) {
  return <PlatformContext.Provider value={shell}>{children}</PlatformContext.Provider>;
}

/** The ShellApi: the nearest PlatformProvider's, else platform(). Read `capabilities` to hide what the shell lacks. */
export function usePlatform(): ShellApi {
  return useContext(PlatformContext) ?? platform();
}
