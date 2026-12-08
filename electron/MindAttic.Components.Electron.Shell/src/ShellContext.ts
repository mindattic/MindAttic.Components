import { createContext, useContext } from "react";
import type { AppDefinition } from "./defineApp.js";

export const ShellContext = createContext<AppDefinition | undefined>(undefined);

/** The mounted app and its registry. */
export function useShell(): AppDefinition {
  const app = useContext(ShellContext);
  if (!app) throw new Error("useShell must be called inside a mounted Shell app (mountApp or <ShellRoot>).");
  return app;
}
