export {
  parseAccelerator,
  canonicalAccelerator,
  formatAccelerator,
  toShortcut,
  InvalidAcceleratorError,
  type Accelerator,
} from "./accelerator.js";
export {
  shortcutBindings,
  commandApplies,
  scopeSelector,
  DuplicateShortcutError,
  type ShortcutBinding,
} from "./shortcutRegistry.js";
export { CommandsProvider } from "./CommandsProvider.js";
export { PaletteHost, openPalette, closePalette, commandsPlugin, type PaletteHostProps, type PaletteRequest } from "./PaletteHost.js";
