import { tauriRendererPreset } from "@mindattic/tauri-shell/build";

export default tauriRendererPreset({
  rendererRoot: ".",
  outDir: "dist",
  port: 5175,
});
