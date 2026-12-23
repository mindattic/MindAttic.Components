import { IpcChannel } from "@mindattic/electron-bridge/main";
import type { LaunchInfo } from "@mindattic/electron-bridge/preload";
import { ipcMain, type BrowserWindow } from "electron";
import { TOUR_SWITCH, userArgv } from "./userArgv.js";
import { senderWindow } from "./windows/windowControls.js";

export { TOUR_SWITCH };

/** The environment variable a tour sets to `1` for the app's backends. */
export const TOUR_ENV_VAR = "MINDATTIC_TOUR";

/** One of `launch`: a switch that takes the next argument (`--ticket ID` or `--ticket=ID`), or a flag. */
export interface LaunchSwitch {
  /** The switch, e.g. `--ticket`. */
  readonly switch: string;
  /** Default: `value`. */
  readonly kind?: "value" | "flag";
}

/** The app's launch arguments by name: a switch (`--ticket`, a value switch) or a LaunchSwitch. */
export type LaunchMapping = Readonly<Record<string, string | LaunchSwitch>>;

/** `launch` with the opt-in: launch info also carries the user's own arguments and the launch's working directory. */
export interface LaunchOptions {
  /** Adds `argv` and `workingDirectory` to `launchInfo()` and `onLaunch`, on the first and every second launch. */
  readonly commandLine: true;
  /** The app's launch switches by name. Default: none. */
  readonly switches?: LaunchMapping;
}

/** Splits `createApp({ launch })` into its mapping and the opt-in. A mapping's own `commandLine` is never `true`. */
export function resolveLaunch(launch: LaunchMapping | LaunchOptions = {}): { mapping: LaunchMapping; commandLine: boolean } {
  if (launch.commandLine === true) return { mapping: (launch as LaunchOptions).switches ?? {}, commandLine: true };
  return { mapping: launch as LaunchMapping, commandLine: false };
}

const SWITCH_PATTERN = /^--[a-z0-9][a-z0-9-]*$/;
const RESERVED_SWITCHES = new Set([TOUR_SWITCH, "--remote-debugging-port"]);
const MAX_VALUE_LENGTH = 4096;

function launchSwitch(spec: string | LaunchSwitch): Required<LaunchSwitch> {
  return typeof spec === "string" ? { switch: spec, kind: "value" } : { switch: spec.switch, kind: spec.kind ?? "value" };
}

/** Throws unless every switch is a lower-case `--switch` of the app's own, not `--tour` or a Chromium one the kit relies on. */
export function assertLaunchMapping(mapping: LaunchMapping): void {
  const seen = new Set<string>();
  for (const [name, spec] of Object.entries(mapping)) {
    const { switch: flag } = launchSwitch(spec);
    if (!SWITCH_PATTERN.test(flag) || RESERVED_SWITCHES.has(flag) || seen.has(flag)) {
      throw new Error(`createApp: launch "${name}" switch "${flag}" must be a lower-case --switch of the app's own, used once.`);
    }
    seen.add(flag);
  }
}

/**
 * Reads the mapped switches from a command line. Only reads it: `argv` (and `process.argv`) are never changed, so
 * Chromium's own switches such as `--remote-debugging-port` keep working. A value switch followed by another switch,
 * or by nothing, is absent.
 */
export function parseLaunchArgs(argv: readonly string[], mapping: LaunchMapping = {}): LaunchInfo {
  const args: Record<string, string | true> = {};
  const specs = Object.entries(mapping).map(([name, spec]) => ({ name, ...launchSwitch(spec) }));
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    for (const spec of specs) {
      if (spec.kind === "flag") {
        if (arg === spec.switch) args[spec.name] = true;
        continue;
      }
      let value: string | undefined;
      if (arg.startsWith(`${spec.switch}=`)) value = arg.slice(spec.switch.length + 1);
      else if (arg === spec.switch) {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) value = next;
      }
      if (value !== undefined && value.length > 0 && value.length <= MAX_VALUE_LENGTH) args[spec.name] = value;
    }
  }
  return { args, tour: argv.includes(TOUR_SWITCH) };
}

export interface LaunchHostOptions {
  readonly mapping: LaunchMapping;
  /** Whether launch info carries `argv` and `workingDirectory`. */
  readonly commandLine: boolean;
  /** The renderer's origin: only its main frames may read the launch info. */
  readonly origin: string;
  readonly getWindow: () => BrowserWindow | undefined;
}

/**
 * Serves `desktop.launchInfo()` from the first launch's command line, and on a second launch replaces it with the
 * second command line's arguments (the tour stays the first launch's) and sends it to the main window.
 */
export class LaunchHost {
  #info: LaunchInfo;
  #read = false;

  constructor(private readonly options: LaunchHostOptions) {
    assertLaunchMapping(options.mapping);
    this.#info = this.#parse(process.argv, process.cwd());
    ipcMain.handle(IpcChannel.launchInfo, (event): LaunchInfo => {
      senderWindow(event, options.origin);
      this.#read = true;
      return this.#info;
    });
  }

  get info(): LaunchInfo {
    return this.#info;
  }

  /** Takes a second launch's command line and working directory. */
  relay(argv: readonly string[], workingDirectory: string): void {
    this.#info = { ...this.#parse(argv, workingDirectory), tour: this.#info.tour };
    const window = this.options.getWindow();
    if (!window || window.isDestroyed()) return;
    // A loading page gets this launch from launchInfo(), unless it already asked: then only the event can tell it.
    if (!window.webContents.isLoading() || (this.options.commandLine && this.#read)) {
      window.webContents.send(IpcChannel.launch, this.#info);
    }
  }

  #parse(argv: readonly string[], workingDirectory: string): LaunchInfo {
    const { mapping, commandLine } = this.options;
    const info = parseLaunchArgs(argv, mapping);
    if (!commandLine) return info;
    const own = new Set(Object.values(mapping).map((spec) => launchSwitch(spec).switch));
    return { ...info, argv: userArgv(argv, process.defaultApp, own), workingDirectory };
  }
}
