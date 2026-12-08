# Two backends sample

A minimal `createApp` app with two backends: an in-process Node host (`createNodeHost`) named `node`, and the sample
UiHost at `dotnet/samples/MindAttic.Components.Electron.Host.Sample` named `echo`, which Main starts and supervises. It
registers the `mindattic-sample://` scheme and a Sample > Ping menu item (`CmdOrCtrl+Shift+P`).

```text
dotnet build dotnet/samples/MindAttic.Components.Electron.Host.Sample
cd electron
npm run build
npx electron MindAttic.Components.Electron.Main/samples/two-backends
npx electron MindAttic.Components.Electron.Main/samples/two-backends mindattic-sample://menu/sample.ping
```

The second launch hands its link to the first and exits. The first routes the link to the renderer, and a
`mindattic-sample://menu/<id>` link also clicks that menu item. The renderer logs each deep link and menu command it
receives, and Main logs the echo backend's state, so killing the UiHost shows the supervisor restarting it. Everything
goes to the console and to MindAttic.Log under `MindAttic.Components.Electron.Main.Sample`. On launch, `main.mjs`
bundles the Bridge preload into `out/preload.cjs`.
