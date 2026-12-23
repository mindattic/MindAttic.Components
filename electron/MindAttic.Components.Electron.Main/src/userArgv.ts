/** The switch that starts an app as a tour. */
export const TOUR_SWITCH = "--tour";

/** Switches Chromium, Electron, Node or the kit read, left out with or without a value. */
const RUNTIME_SWITCHES = new Set([
  TOUR_SWITCH,
  "--allow-file-access-from-files",
  "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows",
  "--disable-dev-shm-usage",
  "--disable-gpu",
  "--disable-gpu-compositing",
  "--disable-gpu-sandbox",
  "--disable-hardware-acceleration",
  "--disable-http-cache",
  "--disable-http2",
  "--disable-renderer-backgrounding",
  "--disable-software-rasterizer",
  "--enable-logging",
  "--enable-unsafe-swiftshader",
  "--force_high_performance_gpu",
  "--force_low_power_gpu",
  "--ignore-certificate-errors",
  "--ignore-gpu-blocklist",
  "--in-process-gpu",
  "--inspect",
  "--inspect-brk",
  "--inspect-brk-node",
  "--no-deprecation",
  "--no-proxy-server",
  "--no-sandbox",
  "--no-stdio-init",
  "--remote-debugging-pipe",
  "--remote-debugging-port",
  "--throw-deprecation",
  "--trace-deprecation",
  "--trace-warnings",
]);

/**
 * Runtime switches that need a value, left out only as `--switch=value`, the one form Chromium reads. An app's own
 * `--log-file D:\a.log` keeps both parts, so its value never passes for a bare path.
 */
const RUNTIME_VALUE_SWITCHES = new Set([
  "--auth-negotiate-delegate-whitelist",
  "--auth-server-whitelist",
  "--disable-blink-features",
  "--disable-features",
  "--disk-cache-dir",
  "--disk-cache-size",
  "--enable-blink-features",
  "--enable-features",
  "--force-color-profile",
  "--force-device-scale-factor",
  "--force-fieldtrials",
  "--host-resolver-rules",
  "--host-rules",
  "--inspect-port",
  "--inspect-publish-uid",
  "--js-flags",
  "--lang",
  "--log-file",
  "--log-level",
  "--log-net-log",
  "--original-process-start-time",
  "--proxy-bypass-list",
  "--proxy-pac-url",
  "--proxy-server",
  "--remote-allow-origins",
  "--remote-debugging-address",
  "--use-angle",
  "--use-gl",
  "--user-data-dir",
  "--v",
  "--vmodule",
]);

/** Where an unpacked start's own arguments begin: after the app path, found the way Electron's default app finds it. */
function afterAppPath(argv: readonly string[]): number {
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "-r" || arg === "--require") i++;
    else if (arg.startsWith("--app=") || !arg.startsWith("-")) return i + 1;
  }
  return argv.length;
}

/**
 * The arguments the user gave the app, in the order typed: `argv` without the exe, the app path of an `unpacked` start
 * (`electron .`), `--tour` and the switches Chromium, Electron and Node read. A switch in `ownSwitches` stays whatever
 * its name, and so does everything after a `--`.
 */
export function userArgv(argv: readonly string[], unpacked: boolean, ownSwitches: ReadonlySet<string>): string[] {
  const args = argv.slice(unpacked ? afterAppPath(argv) : 1);
  const terminator = args.indexOf("--");
  return args.filter((arg, index) => {
    if (terminator !== -1 && index >= terminator) return true;
    const equals = arg.indexOf("=");
    const name = equals === -1 ? arg : arg.slice(0, equals);
    if (ownSwitches.has(name)) return true;
    return !RUNTIME_SWITCHES.has(name) && !(equals !== -1 && RUNTIME_VALUE_SWITCHES.has(name));
  });
}
