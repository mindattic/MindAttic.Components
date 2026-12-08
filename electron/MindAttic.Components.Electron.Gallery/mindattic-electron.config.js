/** Options for `mindattic-electron` (build, dev, release); everything left out is the kit's default. */
export default {
  appName: "MindAttic.Components.Gallery",
  main: { entry: "src/main/main.ts", bundle: [/^@mindattic\//] },
  preload: { entry: "src/preload/preload.ts" },
  builder: {
    appId: "com.mindattic.gallery",
    config: { productName: "MindAttic Gallery", executableName: "MindAttic.Components.Gallery.Electron" },
  },
};
