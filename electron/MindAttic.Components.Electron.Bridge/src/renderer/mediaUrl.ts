import type { MindatticApi } from '../preload/api.js';

/** The path prefix Main serves approved local files under: `app://<name>/media-file/C%3A/Pics/a.png`. */
export const MEDIA_FILE_PATH = '/media-file/';

/**
 * The URL of a local file by its absolute path, for `<img>`, `<video>` or fetch(): `C:\Pics\a.png`,
 * `\\server\share\a.png` or `/home/me/a.png`. It grants nothing: Main answers 404 unless the app's own UiHost approved
 * the file or a folder it lies in (`IElectronMedia`). Throws for a path that is not absolute, a device path (`\\?\`),
 * or when the app was made without `createApp({ approvedMedia })`.
 */
export function mediaUrl(file: string): string {
  const origin = (globalThis as { mindattic?: Partial<MindatticApi> }).mindattic?.mediaOrigin;
  if (origin === undefined) throw new Error('mediaUrl needs an Electron app made with createApp({ approvedMedia }).');
  return origin + mediaFilePath(file);
}

/** The path part of `mediaUrl`: one URL segment per folder, so a file's relative links (a glTF's .bin) work. */
export function mediaFilePath(file: string): string {
  const drive = /^([A-Za-z]:)[\\/](.*)$/s.exec(file);
  const unc = /^[\\/]{2}(?![?.](?:[\\/]|$))(.+)$/s.exec(file);
  if (drive) return encode([drive[1] ?? ''], (drive[2] ?? '').split(/[\\/]/), 0);
  // The server and the share are the root of a network path: `..` never climbs past them.
  if (unc) return encode(['unc'], (unc[1] ?? '').split(/[\\/]/), 2);
  if (/^\/(?!\/)/.test(file)) return encode(['root'], file.split('/'), 0);
  throw new Error(`mediaUrl needs an absolute file path, not "${file}".`);
}

function encode(root: readonly string[], names: readonly string[], fixed: number): string {
  // Resolved here, because a URL parser would let `..` climb out of the prefix.
  const path: string[] = [];
  for (const name of names) {
    if (name === '..') {
      if (path.length > fixed) path.pop();
    } else if (name !== '' && name !== '.') path.push(name);
  }
  // Half a surrogate pair, which a Windows name may hold, has no URL form: that file is a 404 instead of a throw.
  return MEDIA_FILE_PATH + [...root, ...path].map((name) => encodeURIComponent(name.replace(/[\uD800-\uDFFF]/gu, '\uFFFD'))).join('/');
}
