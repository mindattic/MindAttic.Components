import { DEFAULT_BACKEND } from "@mindattic/electron-bridge";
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
import { AppFrame, type AppFrameProps } from "./layout/AppFrame.js";
import { Router } from "./routing/router.js";
import { restoreTheme, setThemeChoice, useThemeChoice } from "./settings/restoreTheme.js";
import { ShellContext } from "./ShellContext.js";

/** One of `bridges`: a backend named in Main's `createApp({ backends })`. */
export interface ShellBridgeOptions {
  /** Default: mountApp creates one with createBridge({ backend: name, role }). ShellRoot renders only entries with one. */
  readonly bridge?: Bridge;
  /** The backend's contract, for typed calls with its timeouts. */
  readonly contract?: ContractSpec;
  /** The hello `role` the Bridge mountApp creates sends. Ignored with `bridge`. */
  readonly role?: string;
  /** What the connection banner and About call it. Default: the name. */
  readonly label?: string;
}

export interface ShellOptions {
  /**
   * The Bridge to the backend named "default". Default: createBridge() over the preload. false: no default backend
   * (unbound host hooks unavailable).
   */
  readonly bridge?: Bridge | false;
  /** The hello `role` the Bridge mountApp creates sends (PROTOCOL.md section 3). Default: none. Ignored with `bridge`. */
  readonly role?: string;
  /** The app's contract (defineContract), for typed calls with its timeouts. */
  readonly contract?: ContractSpec;
  /**
   * More backends by name, each with its own Bridge, reconnect, state mirror and banner line. Hooks reach one with
   * `createHostHooks(contract, { backend: name })` or `useConnectionState(name)`; unbound hooks use "default".
   */
  readonly bridges?: Readonly<Record<string, ShellBridgeOptions>>;
  /** What the connection banner and About call the "default" backend when there are `bridges`. Default: "default". */
  readonly label?: string;
  /** The first theme when nothing is saved. Default: the tokens' default. */
  readonly defaultTheme?: ThemeChoice;
  /** Route Main's deep links to pages. Default true. */
  readonly deepLinks?: boolean;
  /**
   * AppFrame's options and slots (title, sidebarFooter, titleBarCenter, statusBarStart, statusBarEnd, menu, actions,
   * notFound, persistKey), so an app fills the frame without rendering ShellRoot and AppFrame itself. Ignored with `children`.
   */
  readonly frame?: AppFrameProps;
}

export interface ShellRootProps extends ShellOptions {
  readonly app: AppDefinition;
  /** What fills the window. Default <AppFrame {...frame} />. */
  readonly children?: ReactNode;
}

/**
 * The app inside KitProvider, (unless bridge is false) BridgeProvider and the hash Router, with DialogHost and ToastHost
 * mounted once. Children default to the standard layout, AppFrame; import "@mindattic/electron-shell/styles.css" once.
 * The theme choice is the Shell's (ThemePicker, the Change Theme command and setThemeChoice share it) and is saved.
 */
export function ShellRoot({
  app,
  bridge,
  contract,
  bridges = {},
  label,
  defaultTheme,
  deepLinks,
  frame,
  children,
}: ShellRootProps) {
  const theme = useThemeChoice(defaultTheme);
  const content = (
    <ShellContext value={app}>
      <Router deepLinks={deepLinks}>{children ?? <AppFrame {...frame} />}</Router>
      <DialogHost />
      <ToastHost />
    </ShellContext>
  );
  const withDefault = bridge ? (
    <BridgeProvider bridge={bridge} name={DEFAULT_BACKEND} label={label} contract={contract}>
      {content}
    </BridgeProvider>
  ) : (
    content
  );
  const provided = Object.entries(bridges).reduceRight<ReactNode>(
    (inner, [name, spec]) =>
      spec.bridge ? (
        <BridgeProvider bridge={spec.bridge} name={name} label={spec.label ?? name} contract={spec.contract}>
          {inner}
        </BridgeProvider>
      ) : (
        inner
      ),
    withDefault,
  );
  return (
    <KitProvider theme={theme} onThemeChange={setThemeChoice}>
      {provided}
    </KitProvider>
  );
}

export interface MountedApp {
  /** The "default" Bridge mountApp created or was given; undefined with bridge: false. */
  readonly bridge?: Bridge;
  /** The Bridge of each of `bridges`, created or given. */
  readonly bridges: Readonly<Record<string, Bridge>>;
  /** Unmounts the app and, when mountApp created the Bridge, disposes it. */
  unmount(): void;
}

/** Renders the app into `container` (an element or a selector such as "#root"). */
export function mountApp(app: AppDefinition, container: Element | string, options: ShellOptions = {}): MountedApp {
  const element = typeof container === "string" ? document.querySelector(container) : container;
  if (!element)
    throw new Error(`mountApp: no element matches "${typeof container === "string" ? container : container.tagName}".`);
  const owned = options.bridge === undefined;
  const bridge = options.bridge === undefined ? createBridge({ role: options.role }) : options.bridge || undefined;
  const created: Bridge[] = [];
  const bridges: Record<string, Bridge> = {};
  const specs: Record<string, ShellBridgeOptions> = {};
  for (const [name, spec] of Object.entries(options.bridges ?? {})) {
    if (name === DEFAULT_BACKEND)
      throw new Error('mountApp: the "default" backend is the bridge, role and contract options.');
    let own = spec.bridge;
    if (!own) {
      own = createBridge({ backend: name, role: spec.role });
      created.push(own);
    }
    bridges[name] = own;
    specs[name] = { ...spec, bridge: own };
  }
  restoreTheme(options.defaultTheme);
  const root = createRoot(element);
  root.render(<ShellRoot {...options} app={app} bridge={bridge ?? false} bridges={specs} />);
  return {
    bridge,
    bridges,
    unmount() {
      root.unmount();
      if (owned) bridge?.dispose();
      for (const own of created) own.dispose();
    },
  };
}
