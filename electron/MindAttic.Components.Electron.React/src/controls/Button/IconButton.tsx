import { Button, type ButtonProps } from "./Button.js";

export interface IconButtonProps extends Omit<ButtonProps, "icon" | "label" | "iconOnly"> {
  /** A glyph from the icon font (e.g. "") or any element. */
  readonly icon: NonNullable<ButtonProps["icon"]>;
  /** The accessible name and tooltip; required, since nothing else names the button. */
  readonly label: string;
}

/** An icon-only Button: the MaIconButton preset, with no styles of its own. */
export function IconButton({ preset = "MaIconButton", ...props }: IconButtonProps) {
  return <Button {...props} preset={preset} iconOnly />;
}
