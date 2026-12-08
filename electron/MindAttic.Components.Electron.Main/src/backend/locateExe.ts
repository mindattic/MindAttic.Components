import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { app } from "electron";

/** The placeholder in `devPath` replaced by each of `configurations` in turn. */
export const CONFIGURATION_PLACEHOLDER = "{configuration}";

export interface LocateExeOptions {
  /** The app's name; the default exe is `<appName>.UiHost.exe` (no `.exe` off Windows). */
  readonly appName: string;
  /**
   * An environment variable naming the exe (e.g. `MINDATTIC_ORCHESTRATOR_EXE`), absolute or relative to the app path.
   * When it is set, it is the only candidate, ahead of `exe`.
   */
  readonly exeEnv?: string;
  /** An explicit exe path, absolute or relative to the app path. When set, it is the only candidate. */
  readonly exe?: string;
  /** The exe's file name, when it is not `<appName>.UiHost`. */
  readonly exeName?: string;
  /** An installed backend's folder beside the app's: searches `<app exe folder>/../<installFolder>/<exe name>`. */
  readonly installFolder?: string;
  /**
   * Where the exe is in a dev checkout, relative to the app path; used only when the app is not packaged. Several are
   * searched in order. `{configuration}` in a path is replaced by each of `configurations` in turn.
   */
  readonly devPath?: string | readonly string[];
  /** The build configurations `{configuration}` takes, in order. Default: Debug then Release under NODE_ENV=development, else Release then Debug. */
  readonly configurations?: readonly string[];
  /** More paths searched after the kit's own, absolute or relative to the app path. */
  readonly candidates?: readonly string[];
  /** Replaces or reorders the search: given the kit's candidates (with `candidates`), returns the paths to search. */
  readonly locate?: (candidates: readonly string[]) => readonly string[];
}

function devPaths(options: LocateExeOptions): string[] {
  const paths = typeof options.devPath === "string" ? [options.devPath] : [...(options.devPath ?? [])];
  const configurations =
    options.configurations ?? (process.env["NODE_ENV"] === "development" ? ["Debug", "Release"] : ["Release", "Debug"]);
  return paths.flatMap((path) =>
    path.includes(CONFIGURATION_PLACEHOLDER)
      ? configurations.map((configuration) => path.split(CONFIGURATION_PLACEHOLDER).join(configuration))
      : [path],
  );
}

/**
 * The paths searched for the backend exe, in order: the `exeEnv` variable or `exe` alone when set; else beside the
 * app, the `installFolder`, `resources/backend`, the dev paths (unpackaged only), then `candidates`. `locate` sees the
 * list and has the last word.
 */
export function backendExeCandidates(options: LocateExeOptions): string[] {
  const appPath = app.getAppPath();
  const fromApp = (path: string): string => (isAbsolute(path) ? path : resolve(appPath, path));
  const given = options.exeEnv ? process.env[options.exeEnv] : undefined;
  if (given) return [fromApp(given)];
  if (options.exe) return [fromApp(options.exe)];
  const fileName = options.exeName ?? `${options.appName}.UiHost${process.platform === "win32" ? ".exe" : ""}`;
  const appFolder = dirname(process.execPath);
  const candidates = [join(appFolder, fileName)];
  if (options.installFolder) candidates.push(join(appFolder, "..", options.installFolder, fileName));
  candidates.push(join(process.resourcesPath, "backend", fileName));
  if (!app.isPackaged) candidates.push(...devPaths(options).map(fromApp));
  candidates.push(...(options.candidates ?? []).map(fromApp));
  return options.locate ? options.locate(candidates).map(fromApp) : candidates;
}

/** Finds the backend exe; throws naming every path searched when none exists. */
export function locateBackendExe(options: LocateExeOptions): string {
  const candidates = backendExeCandidates(options);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error(`The ${options.appName} backend was not found. Searched: ${candidates.join("; ")}`);
  return found;
}
