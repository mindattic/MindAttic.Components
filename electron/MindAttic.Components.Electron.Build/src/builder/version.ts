import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export interface RepoVersion {
  /** The whole-number version, e.g. 4. */
  readonly major: number;
  /** The same as electron-builder wants it: `<major>.0.0`. */
  readonly semver: string;
  /** Where it was read: the Directory.Build.props path or the tag name. */
  readonly source: string;
}

/** The nearest folder at or above `start` holding `.git`, or undefined outside a repo. */
export function findRepoRoot(start: string): string | undefined {
  for (let folder = resolve(start); ; folder = dirname(folder)) {
    if (existsSync(join(folder, ".git"))) return folder;
    if (dirname(folder) === folder) return undefined;
  }
}

/** Parses `4`, `4.0` or `4.0.0` (with an optional leading v or V); anything with a non-zero minor or patch is refused. */
export function parseWholeVersion(text: string, source: string): RepoVersion {
  const match = /^[vV]?(\d+)(?:\.0){0,2}$/.exec(text.trim());
  if (!match?.[1]) {
    throw new Error(`${source} has version "${text.trim()}", which is not a whole number (1, 2, 3 or N.0.0).`);
  }
  const major = Number(match[1]);
  return { major, semver: `${major}.0.0`, source };
}

function versionFromProps(file: string): RepoVersion | undefined {
  const match = /<Version>([^<]*)<\/Version>/.exec(readFileSync(file, "utf8"));
  return match?.[1] === undefined ? undefined : parseWholeVersion(match[1], file);
}

function versionFromTags(repoRoot: string): RepoVersion | undefined {
  let tags: string;
  try {
    tags = execFileSync("git", ["tag", "--list"], { cwd: repoRoot, encoding: "utf8" });
  } catch {
    return undefined;
  }
  let best: RepoVersion | undefined;
  for (const tag of tags.split(/\r?\n/)) {
    if (!/^[vV]\d+(?:\.0){0,2}$/.test(tag)) continue;
    const version = parseWholeVersion(tag, `tag ${tag}`);
    if (!best || version.major > best.major) best = version;
  }
  return best;
}

/**
 * The repo's whole-number version: the `<Version>` of the nearest Directory.Build.props from `start` up to the repo
 * root, else the highest `vN` (or `VN`) git tag. Throws when neither exists or the version is not a whole number.
 */
export function readRepoVersion(start: string): RepoVersion {
  const repoRoot = findRepoRoot(start);
  for (let folder = resolve(start); ; folder = dirname(folder)) {
    const props = join(folder, "Directory.Build.props");
    if (existsSync(props)) {
      const version = versionFromProps(props);
      if (version) return version;
    }
    if (folder === repoRoot || dirname(folder) === folder) break;
  }
  const tagged = repoRoot ? versionFromTags(repoRoot) : undefined;
  if (tagged) return tagged;
  throw new Error(`No version found for ${start}: no Directory.Build.props <Version> up to the repo root and no vN tag.`);
}
