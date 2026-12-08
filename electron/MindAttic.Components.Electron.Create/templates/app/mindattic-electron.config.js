/** Options for `mindattic-electron` (build, dev, release); everything left out is the kit's default. */
export default {
  appName: "__APP__",
  main: { bundle: [/^@mindattic\//] },
  builder: {
    appId: "__APP_ID__",
    config: { productName: "__PRODUCT__", executableName: "__EXE__" },
  },
};
