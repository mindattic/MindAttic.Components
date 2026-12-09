import { rendererPreset } from "@mindattic/electron-build/vite";

// The Electron kit's renderer preset until the Tauri kit ships its own (M.COMP-T587). The kit's packages come from
// ..\..\electron by folder, so React is deduped to this workspace's copy.
export default rendererPreset({
  rendererRoot: ".",
  outDir: "dist",
  port: 5175,
  // The webviews Tauri 2 runs in: WebView2 on Windows, WKWebView elsewhere.
  target: process.env.TAURI_ENV_PLATFORM === "windows" || process.platform === "win32" ? "chrome105" : "safari15",
  config: {
    resolve: { dedupe: ["react", "react-dom", "@mindattic/electron-bridge", "@mindattic/electron-react"] },
    server: { watch: { ignored: ["**/src-tauri/**"] } },
  },
});
