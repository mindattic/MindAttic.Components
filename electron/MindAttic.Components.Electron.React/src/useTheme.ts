import { useContext } from "react";
import { ThemeContext, type ThemeContextValue } from "./KitProvider.js";

/** The theme on screen, the user's choice and setTheme; must be called under a KitProvider. */
export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be called inside a <KitProvider>.");
  return value;
}
