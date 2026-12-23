import type { BrowserState } from "@mindattic/electron-bridge";
import { useEffect, useImperativeHandle, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { cx } from "../../cx.js";
import { AddressBar, type AddressBarAction } from "../AddressBar/AddressBar.js";
import { Button } from "../Button/Button.js";
import { EmptyState } from "../EmptyState/EmptyState.js";
import { FindBar } from "./FindBar.js";
import { useEmbeddedBrowser, type EmbeddedBrowserBinding } from "./useEmbeddedBrowser.js";

const GLOBE = "\uE774";

export interface EmbeddedBrowserHandle {
  /** The view's state, once it is open. */
  readonly state: BrowserState | undefined;
  /** Opens an http(s) address; rejects when it is refused. Not stopped by `lockedReason`. */
  navigate(url: string): Promise<void>;
  back(): Promise<void>;
  forward(): Promise<void>;
  reload(): Promise<void>;
  /** Moves the keyboard focus into the page. */
  focusPage(): Promise<void>;
  /** Ends the view and its page; its logins stay. */
  close(): Promise<void>;
}

export interface EmbeddedBrowserProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  /** A browser named in Main's `createApp({ browsers })`. */
  readonly name: string;
  /** Which of several views of it, e.g. an account; Main may give each its own logins. */
  readonly instance?: string;
  /** The page a new view opens; one already open keeps its page. Default: the browser's `url` in Main. */
  readonly url?: string;
  /** The page's accessible name. Default "Web page". */
  readonly label?: string;
  /** Shows the address bar. Default true. */
  readonly addressBar?: boolean;
  /** The address bar's element id. */
  readonly addressBarId?: string;
  /** The element id of the area the page is shown in. */
  readonly pageId?: string;
  /** Shows a Home button that opens this address. */
  readonly homeUrl?: string;
  /**
   * While set, the address bar refuses every action and says this, and the page's right-click menu and keys don't go
   * back, forward or reload. The page's own links and automation still work.
   */
  readonly lockedReason?: string;
  /** Where typed text that isn't an address goes, with a `{query}` placeholder. */
  readonly searchUrlTemplate?: string;
  /** Content at the end of the address bar. */
  readonly actions?: ReactNode;
  readonly onStateChange?: (state: BrowserState) => void;
  readonly handle?: Ref<EmbeddedBrowserHandle>;
}

/** What the area shows when there is no page to put over it. */
function Placeholder({ supported, state, failure, run, reopen }: EmbeddedBrowserBinding) {
  if (!supported) {
    return <EmptyState compact icon={GLOBE} title="Web pages open only in the desktop app" />;
  }
  if (failure !== undefined || state?.closed) {
    return (
      <EmptyState
        compact
        icon={GLOBE}
        title={failure === undefined ? "The page is closed" : "The page could not be opened"}
        description={failure}
        actions={<Button onClick={reopen}>Open it again</Button>}
      />
    );
  }
  if (state?.crashed || state?.error) {
    return (
      <EmptyState
        compact
        icon={GLOBE}
        title={state.crashed ? "The page stopped working" : "The page did not load"}
        description={state.crashed ? undefined : state.error && `${state.error.url}: ${state.error.description}`}
        actions={<Button onClick={() => { run({ type: "reload" }).catch(() => undefined); }}>Try again</Button>}
      />
    );
  }
  return null;
}

/**
 * A web page inside the app (as WPF's AddressBar over a WebView2): Main owns the page and draws it over this control's
 * area, with the address bar above. Ctrl+F (here or in the page) and the page's Find menu item open a find bar on its
 * own row. The page keeps running while this isn't mounted. It covers everything the app
 * draws there, so it hides under the kit's modals, menus and popovers; mark an overlay of your own `data-covers-browser`.
 */
export function EmbeddedBrowser({
  name,
  instance,
  url,
  label = "Web page",
  addressBar = true,
  addressBarId,
  pageId,
  homeUrl,
  lockedReason,
  searchUrlTemplate,
  actions,
  onStateChange,
  handle,
  className,
  onKeyDown,
  ...rest
}: EmbeddedBrowserProps) {
  const area = useRef<HTMLDivElement>(null);
  const binding = useEmbeddedBrowser(area, { name, instance, url });
  const { state, run } = binding;
  const [refusal, setRefusal] = useState<string>();

  const onStateChangeRef = useRef(onStateChange);
  useEffect(() => { onStateChangeRef.current = onStateChange; }, [onStateChange]);
  useEffect(() => { if (state) onStateChangeRef.current?.(state); }, [state]);

  // Main's right-click menu and keys move the page themselves, so it has to know of the lock.
  const locked = lockedReason !== undefined && lockedReason !== "";
  const opened = !!state && !state.closed;
  useEffect(() => {
    // The view may have just closed; its state says so.
    if (opened) run({ type: "lock", locked }).catch(() => undefined);
  }, [opened, locked, run]);

  useImperativeHandle(
    handle,
    () => ({
      state,
      navigate: (target) => run({ type: "navigate", url: target }),
      back: () => run({ type: "back" }),
      forward: () => run({ type: "forward" }),
      reload: () => run({ type: "reload" }),
      focusPage: () => run({ type: "focus" }),
      close: () => run({ type: "close" }),
    }),
    [state, run],
  );

  const onAction = (action: AddressBarAction, target?: string): void => {
    setRefusal(undefined);
    const address = action === "home" ? homeUrl : target;
    const done =
      action === "navigate" || action === "home"
        ? run({ type: "navigate", url: address ?? "" }).then(() => run({ type: "focus" }))
        : run({ type: action });
    done.catch((error: unknown) => { setRefusal(error instanceof Error ? error.message : String(error)); });
  };

  // Keys typed in the page don't reach this: Main watches for Ctrl+F there.
  const onFindKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    onKeyDown?.(event);
    if (event.defaultPrevented || !opened || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    if (event.key.toLowerCase() !== "f") return;
    event.preventDefault();
    event.stopPropagation();
    run({ type: "openFind" }).catch(() => undefined);
  };

  return (
    <div {...rest} className={cx("ma-browser", className)} onKeyDown={onFindKey}>
      {addressBar && (
        <AddressBar
          id={addressBarId}
          url={state?.url ?? ""}
          loading={state?.loading}
          canGoBack={state?.canGoBack}
          canGoForward={state?.canGoForward}
          showHome={homeUrl !== undefined}
          lockedReason={lockedReason}
          notice={refusal}
          searchUrlTemplate={searchUrlTemplate}
          actions={actions}
          onAction={onAction}
        />
      )}
      {state?.find && !state.closed && <FindBar key={`${state.name}/${state.instance}`} find={state.find} run={run} />}
      <div ref={area} id={pageId} role="region" aria-label={label} aria-busy={state?.loading} className="ma-browser__page">
        <Placeholder {...binding} />
      </div>
    </div>
  );
}
