import { cpSync, existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildUnpacked, findRepoRoot, readAppName, readRepoVersion } from "../builder/config.js";
import { loadAppOptions, runBuild } from "./build.js";

/** Options of `mindattic-electron release`; relative paths resolve against the app folder. */
export interface ReleaseOptions {
  /** The UiHost's dotnet publish folder, copied into resources/backend. Default: none. */
  uiHost?: string;
  /** The old UI's own Release output, deployed in the same folder; any file of ours it also has stops the release. */
  beside?: string;
  /** Default: artifacts/Release/<App>.Electron under the repo root (the app folder outside a repo). */
  outDir?: string;
}

function log(message: string): void {
  console.log(`[mindattic-electron] ${message}`);
}

/** Paths under `ours`, relative to it, that also exist under `theirs`; folders both have are compared inside. */
export function findCollisions(ours: string, theirs: string, relative = ""): string[] {
  const collisions: string[] = [];
  for (const entry of readdirSync(join(ours, relative), { withFileTypes: true })) {
    const path = join(relative, entry.name);
    const other = join(theirs, path);
    if (!existsSync(other)) continue;
    if (entry.isDirectory() && statSync(other).isDirectory()) collisions.push(...findCollisions(ours, theirs, path));
    else collisions.push(path);
  }
  return collisions;
}

function existingFolder(root: string, path: string, what: string): string {
  const folder = resolve(root, path);
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new Error(`The ${what} folder ${folder} does not exist.`);
  return folder;
}

/**
 * `mindattic-electron release`: builds the app, packages it with the electron-builder preset and writes one flat
 * folder (default artifacts/Release/<App>.Electron) holding <App>.Electron.exe, with the UiHost publish output in
 * resources/backend. With `beside`, a file name the old UI already has deletes the folder and fails the release, so
 * /release can copy the folder over the old UI's deploy without overwriting any of its files. Returns the folder.
 */
export async function runRelease(root: string, overrides: ReleaseOptions = {}): Promise<string> {
  const options = await loadAppOptions(root);
  const release = { ...options.release, ...overrides };
  const appName = options.appName ?? readAppName(root);
  const version = readRepoVersion(root, options.builder?.version);
  const uiHost = release.uiHost === undefined ? undefined : existingFolder(root, release.uiHost, "UiHost publish");
  const beside = release.beside === undefined ? undefined : existingFolder(root, release.beside, "old UI");
  const outDir = release.outDir
    ? resolve(root, release.outDir)
    : join(findRepoRoot(root) ?? root, "artifacts", "Release", `${appName}.Electron`);
  log(`releasing ${appName}.Electron ${String(version.major)} (from ${version.source})`);

  await runBuild(root);
  const unpacked = await buildUnpacked({ ...options.builder, root, appName, version });

  rmSync(outDir, { recursive: true, force: true });
  cpSync(unpacked, outDir, { recursive: true });
  if (uiHost) cpSync(uiHost, join(outDir, "resources", "backend"), { recursive: true });

  if (beside) {
    const collisions = findCollisions(outDir, beside);
    if (collisions.length > 0) {
      rmSync(outDir, { recursive: true, force: true });
      throw new Error(
        `${String(collisions.length)} file(s) would overwrite the old UI's in ${beside}: ${collisions.slice(0, 20).join(", ")}` +
          (collisions.length > 20 ? ", ..." : ""),
      );
    }
    log(`no file collides with the old UI in ${beside}`);
  } else {
    log("no old UI given (release.beside or --beside); file collisions were not checked");
  }
  log(`wrote ${join(outDir, `${appName}.Electron.exe`)}`);
  return outDir;
}
