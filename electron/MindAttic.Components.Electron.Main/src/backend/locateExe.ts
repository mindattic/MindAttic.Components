import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { app } from "electron";

export interface LocateExeOptions {
  /** The app's name; the default exe is `<appName>.UiHost.exe` (no `.exe` off Windows). */
  readonly appName: string;
  /** An explicit exe path, absolute or relative to the app path. When set, it is the only candidate. */
  readonly exe?: string;
  /** The exe's file name, when it is not `<appName>.UiHost`. */
  readonly exeName?: string;
  /** Where the exe is in a dev checkout, relative to the app path; used only when the app is not packaged. */
  readonly devPath?: string;
}

/** The paths searched for the backend exe, in order: explicit, beside the app, in `resources/backend`, the dev path. */
export function backendExeCandidates(options: LocateExeOptions): string[] {
  const appPath = app.getAppPath();
  if (options.exe) return [isAbsolute(options.exe) ? options.exe : resolve(appPath, options.exe)];
  const fileName = options.exeName ?? `${options.appName}.UiHost${process.platform === "win32" ? ".exe" : ""}`;
  const candidates = [join(dirname(process.execPath), fileName), join(process.resourcesPath, "backend", fileName)];
  if (!app.isPackaged && options.devPath) candidates.push(resolve(appPath, options.devPath));
  return candidates;
}

/** Finds the backend exe; throws naming every path searched when none exists. */
export function locateBackendExe(options: LocateExeOptions): string {
  const candidates = backendExeCandidates(options);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error(`The ${options.appName} backend was not found. Searched: ${candidates.join("; ")}`);
  return found;
}
