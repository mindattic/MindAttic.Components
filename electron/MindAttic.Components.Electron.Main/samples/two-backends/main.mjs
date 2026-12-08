import { join } from "node:path";
import { createNodeHost } from "@mindattic/electron-bridge/node";
import { createApp, findDeepLink } from "@mindattic/electron-main";
import { Menu } from "electron";
import { build } from "esbuild";

const here = import.meta.dirname;
const scheme = "mindattic-sample";
const preload = join(here, "out", "preload.cjs");
const echoExe = join(
  here,
  "../../../../dotnet/samples/MindAttic.Components.Electron.Host.Sample/bin/Debug/net10.0/MindAttic.Components.Electron.Host.Sample.exe",
);

await build({
  stdin: { contents: 'import "@mindattic/electron-bridge/preload";', resolveDir: here },
  bundle: true,
  platform: "node",
  format: "cjs",
  external: ["electron"],
  outfile: preload,
  logLevel: "warning",
});

const host = createNodeHost({ name: "Sample.NodeHost" });
host.mapMethod("sample.ping", () => ({ pong: true }));

let log = (message) => console.log(`[sample] ${message}`);

// Not awaited: an ES module main that awaits createApp never sees Electron's ready event.
void createApp({
  name: "two-backends",
  title: "Two backends sample",
  protocol: scheme,
  logName: "MindAttic.Components.Electron.Main.Sample",
  rendererDir: join(here, "renderer"),
  preload,
  menus: {
    appMenu: [
      {
        label: "Sample",
        submenu: [{ id: "sample.ping", label: "Ping", accelerator: "CmdOrCtrl+Shift+P" }, { role: "quit" }],
      },
    ],
  },
  backends: {
    node: { endpoint: host.endpoint() },
    echo: { appName: "Echo.Sample", exe: echoExe },
  },
  onSecondInstance: (argv) => {
    const link = findDeepLink(scheme, argv);
    log(`second launch handed over ${link ? link.url : "no deep link"}`);
    const menuId = link?.path.startsWith("/menu/") ? link.path.slice("/menu/".length) : undefined;
    if (menuId) Menu.getApplicationMenu()?.getMenuItemById(menuId)?.click();
  },
}).then((sample) => {
  if (!sample) return;
  const logger = sample.logger.forCategory("sample");
  log = (message) => logger("info", message);
  sample.backends.echo?.onStateChange((state) => log(`echo backend ${state}`));
  log(`first instance; backends ${Object.keys(sample.options.allBackends).join(", ")}`);
});
