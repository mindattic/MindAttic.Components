/**
 * The kit's Button looks by name. An app adds one without forking Button:
 * `registerButtonVariant("danger", { className: "app-btn--danger" })`, with that class's CSS on --ma-* tokens in the
 * app (setting the --ma-btn-* variables is enough), then `<Button variant="danger">`.
 */
export interface ButtonVariants {
  /** WPF MaButton style: the bordered command button. */
  default: true;
  /** MaPrimaryButton: the one emphasized action, filled with the accent. */
  primary: true;
  /** MaTextButton: a flat filled text button (dialog actions). */
  text: true;
  /** MaToolButton: a borderless icon button with a hover highlight. */
  tool: true;
  /** MaPillChoice / MaPillToggle: a rounded chip that fills with the accent when pressed. */
  pill: true;
  /** MaPinToggle: a small icon toggle inside a menu row. */
  pin: true;
  /** MaTileButton: a large bordered card that fills with the tile hover. */
  tile: true;
  /** MaAccentTile: a tile with an accent bar down its left edge. */
  "accent-tile": true;
  /** MaStatCard: a tile sized for a big value over a caption. */
  "stat-tile": true;
}

/** A kit variant, or any name an app registered. */
export type ButtonVariant = keyof ButtonVariants | (string & {});

export interface ButtonVariantSpec {
  /** The class Button adds for this variant; its CSS styles the look from the --ma-* tokens. */
  readonly className: string;
}

const registry = new Map<string, ButtonVariantSpec>(
  (
    ["default", "primary", "text", "tool", "pill", "pin", "tile", "accent-tile", "stat-tile"] as const satisfies readonly ButtonVariant[]
  ).map((name) => [name, { className: `ma-btn--${name}` }]),
);

/** Adds or replaces a variant; Button picks it up by name on its next render. */
export function registerButtonVariant(name: ButtonVariant, spec: ButtonVariantSpec): void {
  registry.set(name, spec);
}

/** The variant's spec, or undefined when nothing is registered under that name. */
export function buttonVariant(name: string): ButtonVariantSpec | undefined {
  return registry.get(name);
}

/** Every registered variant name. */
export function buttonVariantNames(): string[] {
  return [...registry.keys()];
}
