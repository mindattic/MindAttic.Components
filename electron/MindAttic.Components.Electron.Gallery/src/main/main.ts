import { createApp } from "@mindattic/electron-main";
import { startDemoBackend } from "./demoBackend";

const host = startDemoBackend({ tickMs: 1000, logMs: 1500, metricsMs: 500, chunkMs: 30 });

void createApp({
  name: "gallery",
  title: "MindAttic Gallery",
  protocol: "mindattic-gallery",
  logName: "MindAttic.Components.Gallery",
  permissions: ["clipboard-sanitized-write"],
  browsers: { demo: { partition: "persist:gallery-browser", url: "https://mindattic.com/" } },
  bridgeEndpoint: host.endpoint(),
});
