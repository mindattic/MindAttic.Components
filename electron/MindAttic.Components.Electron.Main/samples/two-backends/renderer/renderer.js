const desktop = globalThis.mindattic?.desktop;

if (!desktop) {
  console.error("sample: window.mindattic.desktop is missing; the preload did not load.");
} else {
  desktop.onMenuCommand((command) => console.log(`sample: menu command ${command.id} from ${command.source}`));
  desktop.onDeepLink((link) => console.log(`sample: deep link ${link.path}`));
  const launch = await desktop.takeDeepLink();
  console.log(`sample: renderer ready${launch ? `, launched with ${launch.path}` : ""}`);
}
