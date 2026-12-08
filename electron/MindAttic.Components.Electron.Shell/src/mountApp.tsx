import type { ContractSpec } from "@mindattic/electron-bridge/contract";
import {
  BridgeProvider,
  createBridge,
  DialogHost,
  KitProvider,
  ToastHost,
  type Bridge,
  type ThemeChoice,
} from "@mindattic/electron-react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { AppDefinition } from "./defineApp.js";
import { AppFrame } from "./layout/AppFrame.js";
import { Router } from "./routing/router.js";
import { restoreTheme, setThemeChoice, useThemeChoice } from "./settings/restoreTheme.js";
import { ShellContext } from "./ShellContext.js";

export interface ShellOptions {
  /** The Bridge to the backend. Default: createBridge() over the preload. false: no backend (host hooks unavailable). */
  readonly bridge?: Bridge | false;
  /** The hello `role` the Bridge mountApp creates sends (PROTOCOL.md section 3). Default: none. Ignored with `bridge`. */
  readonly role?: string;
  /** The app's contract (defineContract), for typed calls with its timeouts. */
  readonly contract?: ContractSpec;
  /** The first theme when nothing is saved. Default: the tokens' default. */
  readonly defaultTheme?: ThemeChoice;
  /** Route Main's deep links to pages. Default true. */
  readonly deepLinks?: boolean;
}

export interface ShellRootProps extends ShellOptions {
  readonly app: AppDefinition;
  /** What fills the window. Default <AppFrame />. */
  readonly children?: ReactNode;
}

/**
 * The app inside KitProvider, (unless bridge is false) BridgeProvider and the hash Router, with DialogHost and ToastHost
 * mounted once. Children default to the standard layout, AppFrame; import "@mindattic/electron-shell/styles.css" once.
 * The theme choice is the Shell's (ThemePicker, the Change Theme command and setThemeChoice share it) and is saved.
 */
export function ShellRoot({ app, bridge, contract, defaultTheme, deepLinks, children }: ShellRootProps) {
  const theme = useThemeChoice(defaultTheme);
  const content = (
    <ShellContext value={app}>
      <Router deepLinks={deepLinks}>{children ?? <AppFrame />}</Router>
      <DialogHost />
      <ToastHost />
    </ShellContext>
  );
  return (
    <KitProvider theme={theme} onThemeChange={setThemeChoice}>
      {bridge ? (
        <BridgeProvider bridge={bridge} contract={contract}>
          {content}
        </BridgeProvider>
      ) : (
        content
      )}
    </KitProvider>
  );
}

export interface MountedApp {
  /** The Bridge mountApp created or was given; undefined with bridge: false. */
  readonly bridge?: Bridge;
  /** Unmounts the app and, when mountApp created the Bridge, disposes it. */
  unmount(): void;
}

/** Renders the app into `container` (an element or a selector such as "#root"). */
export function mountApp(app: AppDefinition, container: Element | string, options: ShellOptions = {}): MountedApp {
  const element = typeof container === "string" ? document.querySelector(container) : container;
  if (!element) throw new Error(`mountApp: no element matches "${String(container)}".`);
  const owned = options.bridge === undefined;
  const bridge = options.bridge === undefined ? createBridge({ role: options.role }) : options.bridge || undefined;
  restoreTheme(options.defaultTheme);
  const root = createRoot(element);
  root.render(<ShellRoot {...options} app={app} bridge={bridge ?? false} />);
  return {
    bridge,
    unmount() {
      root.unmount();
      if (owned) bridge?.dispose();
    },
  };
}
