import { Button, type ButtonProps } from "./Button.js";

export type ToolButtonProps = ButtonProps;

/** A toolbar button: the MaToolButton preset (flat, hover highlight, icon and optional text), no styles of its own. */
export function ToolButton({ preset = "MaToolButton", ...props }: ToolButtonProps) {
  return <Button {...props} preset={preset} />;
}
