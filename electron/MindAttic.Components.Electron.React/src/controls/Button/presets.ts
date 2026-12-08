import type { ButtonVariant } from "./variants.js";

export type ButtonSize = "sm" | "md" | "lg";

/** What a preset sets; any prop the caller passes wins over it. */
export interface ButtonPresetSpec {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  /** A toggle: aria-pressed, flips on click. */
  readonly toggle?: boolean;
  /** Only the icon shows; the label becomes the accessible name and tooltip. */
  readonly iconOnly?: boolean;
}

/** The WPF Theme.xaml button styles by their resource keys. Extend it with registerButtonPreset. */
export interface ButtonPresets {
  MaButton: true;
  MaPrimaryButton: true;
  MaTextButton: true;
  MaToolButton: true;
  MaIconButton: true;
  MaPillChoice: true;
  MaPillToggle: true;
  MaPinToggle: true;
  MaTileButton: true;
  MaAccentTile: true;
  MaStatCard: true;
}

/** A WPF preset, or any name an app registered. */
export type ButtonPreset = keyof ButtonPresets | (string & {});

const registry = new Map<string, ButtonPresetSpec>([
  ["MaButton", { variant: "default" }],
  ["MaPrimaryButton", { variant: "primary" }],
  ["MaTextButton", { variant: "text" }],
  ["MaToolButton", { variant: "tool" }],
  ["MaIconButton", { variant: "tool", iconOnly: true }],
  ["MaPillChoice", { variant: "pill" }],
  ["MaPillToggle", { variant: "pill", toggle: true }],
  ["MaPinToggle", { variant: "pin", toggle: true, iconOnly: true }],
  ["MaTileButton", { variant: "tile" }],
  ["MaAccentTile", { variant: "accent-tile" }],
  ["MaStatCard", { variant: "stat-tile" }],
]);

/** Adds or replaces a named preset. */
export function registerButtonPreset(name: ButtonPreset, spec: ButtonPresetSpec): void {
  registry.set(name, spec);
}

/** The preset's settings, or undefined for an unknown name. */
export function buttonPreset(name: string): ButtonPresetSpec | undefined {
  return registry.get(name);
}

/** Every registered preset name. */
export function buttonPresetNames(): string[] {
  return [...registry.keys()];
}
