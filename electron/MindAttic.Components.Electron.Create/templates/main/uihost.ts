import { createApp } from "@mindattic/electron-main";

await createApp({
  name: "__NAME__",
  title: "__TITLE__",
  protocol: "__SCHEME__",
  bridgeRole: "electron",
  backend: {
    appName: "__APP__",
    exeName: "__UIHOST_EXE__",
    devPath: "__UIHOST_DEV_PATH__",
  },
});
