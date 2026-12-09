import { app } from "electron";
import * as sink from "./sink.js";

export type { LogDetails, LogLevel, LogOpenOptions } from "./sink.js";

/**
 * Vault's roaming root (`MINDATTIC_VAULT_ROAMING_ROOT` verbatim, else `<appData>/MindAttic`), as
 * MindAttic.Vault's `VaultPaths.RoamingRoot` resolves it.
 */
export function roamingRoot(): string {
  return sink.roamingRoot(app.getPath("appData"));
}

/** The app's log folder in the Logging bucket: `%APPDATA%\MindAttic\Logging\<App>`. */
export function logFolder(appId: string): string {
  return sink.logFolder(appId, app.getPath("appData"));
}

/** `VaultPaths.LoggingDbPath(appId)`: the app's one `MindAttic.Log.db`. */
export function loggingDbPath(appId: string): string {
  return sink.loggingDbPath(appId, app.getPath("appData"));
}

/**
 * The main process's MindAttic.Log sink: `@mindattic/electron-main/log`'s logger with Electron's defaults, the
 * database under Electron's appData folder and lines mirrored to the console in an unpackaged app.
 */
export class MindAtticLogger extends sink.MindAtticLogger {
  static override open(appId: string, options: sink.LogOpenOptions = {}): Promise<MindAtticLogger> {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the sink builds with `new this`
    return super.open(appId, electronDefaults(appId, options));
  }

  static override openSync(appId: string, options: sink.LogOpenOptions = {}): MindAtticLogger {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- the sink builds with `new this`
    return super.openSync(appId, electronDefaults(appId, options));
  }
}

function electronDefaults(appId: string, options: sink.LogOpenOptions): sink.LogOpenOptions {
  return {
    ...options,
    file: options.file ?? loggingDbPath(appId),
    mirrorToConsole: options.mirrorToConsole ?? !app.isPackaged,
  };
}
