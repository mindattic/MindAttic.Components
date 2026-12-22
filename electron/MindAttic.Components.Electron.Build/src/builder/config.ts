import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import electronBuilder, { type Configuration } from "electron-builder";
import { readRepoVersion, type VersionSource } from "./version.js";

export { findRepoRoot, parseWholeVersion, readRepoVersion, type RepoVersion, type VersionSource } from "./version.js";

export interface BuilderPresetOptions {
  /** The app folder (holding package.json and dist/). Default: the current directory. */
  root?: string;
  /** `<App>`: the exe is `<App>.Electron.exe`. Default: package.json productName. */
  appName?: string;
  /** A whole number (`"4"`), a RepoVersion or `{ command }` printing one. Default: the repo's (readRepoVersion). */
  version?: VersionSource;
  /** The Windows icon (.ico), relative to root. Default: build/icon.ico when it exists. */
  icon?: string;
  /** Default: com.mindattic.<app name, lower case>. */
  appId?: string;
  /** Where electron-builder writes, relative to root. Default: artifacts/electron-builder. */
  outDir?: string;
  /** Merged over the preset last. */
  config?: Configuration;
}

/** package.json productName of the app at `root`; throws when it has none. */
export function readAppName(root: string): string {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { productName?: string };
  if (!pkg.productName) {
    throw new Error(`${join(root, "package.json")} has no productName; set it (or appName in the config) to <App>.`);
  }
  return pkg.productName;
}

/** Throws when `config` names no Windows icon or its file is missing: electron-builder would use Electron's icon silently. */
function requireIcon(root: string, appName: string, config: Configuration): void {
  const icon = config.win?.icon ?? config.icon;
  if (!icon) {
    throw new Error(
      `${appName} has no icon, so its exe would show Electron's. Add build/icon.ico to ${root} or set builder.icon in ` +
        "mindattic-electron.config.js; when builder.config has its own win block, set the icon in it (win.icon).",
    );
  }
  const buildResources = config.directories?.buildResources ?? "build";
  const candidates = [resolve(root, icon), resolve(root, buildResources, icon)];
  if (!candidates.some((path) => existsSync(path))) {
    throw new Error(`${appName}'s icon "${icon}" does not exist; looked for ${candidates.join(" and ")}.`);
  }
}

/**
 * electron-builder config for an unpacked Windows build: `<App>.Electron.exe` with dist/ in an asar, the app's icon,
 * and the repo's whole-number version as the package version and the exe's file version. Throws when the merged config
 * has no icon or its file is missing.
 */
export function builderPreset(options: BuilderPresetOptions = {}): Configuration {
  const root = resolve(options.root ?? process.cwd());
  const appName = options.appName ?? readAppName(root);
  const version = readRepoVersion(root, options.version);
  const icon = options.icon ?? (existsSync(join(root, "build", "icon.ico")) ? "build/icon.ico" : undefined);
  const preset: Configuration = {
    appId: options.appId ?? `com.mindattic.${appName.toLowerCase()}`,
    productName: appName,
    executableName: `${appName}.Electron`,
    directories: { output: options.outDir ?? "artifacts/electron-builder", buildResources: "build" },
    files: ["dist/**/*", "package.json"],
    asar: true,
    extraMetadata: { version: version.semver },
    buildVersion: version.semver,
    win: { target: [{ target: "dir", arch: ["x64"] }], ...(icon ? { icon } : {}) },
  };
  const config: Configuration = { ...preset, ...options.config };
  requireIcon(root, appName, config);
  return config;
}

/** Runs electron-builder with the preset and returns the unpacked folder holding `<App>.Electron.exe`. */
export async function buildUnpacked(options: BuilderPresetOptions = {}): Promise<string> {
  const root = resolve(options.root ?? process.cwd());
  const config = builderPreset({ ...options, root });
  const { build, Platform, Arch } = electronBuilder;
  await build({ projectDir: root, config, targets: Platform.WINDOWS.createTarget("dir", Arch.x64) });
  return resolve(root, config.directories?.output ?? "artifacts/electron-builder", "win-unpacked");
}
