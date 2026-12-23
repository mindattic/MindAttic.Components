import type { BrowserCommand, BrowserLayout, BrowserState } from "@mindattic/electron-bridge";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { usePlatform } from "../../platform/usePlatform.js";
import { clippingAncestors, placement } from "./placement.js";

export interface EmbeddedBrowserBinding {
  /** False in a shell that can't show one (a browser tab). */
  readonly supported: boolean;
  /** The view's state, once it is open. */
  readonly state: BrowserState | undefined;
  /** Why the view could not be opened. */
  readonly failure: string | undefined;
  /** Runs a command on the view; rejects when it is refused. */
  readonly run: (command: BrowserCommand) => Promise<void>;
  /** Opens the view again after it closed or failed to open. */
  readonly reopen: () => void;
}

const messageOf = (error: unknown): string => {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/^Error invoking remote method '[^']*': (Error: )?/, "");
};

/**
 * Opens Main's view of the browser `name` (and `instance`) and keeps it over `placeholder` while that is on screen:
 * it follows moves, resizes and scrolling, and hides under the kit's modals, menus and popovers. Unmounting hides the
 * view; its page keeps running until `close`, or the window closes. Place each view with one component at a time.
 */
export function useEmbeddedBrowser(
  placeholder: RefObject<Element | null>,
  { name, instance = "", url }: { readonly name: string; readonly instance?: string; readonly url?: string },
): EmbeddedBrowserBinding {
  const { browser } = usePlatform();
  const [latest, setLatest] = useState<BrowserState>();
  const [failed, setFailed] = useState<{ readonly key: string; readonly message: string }>();
  const [opening, setOpening] = useState(0);
  const key = `${name}/${instance}`;
  // Read when a view opens; a later change doesn't move an open page.
  const firstUrl = useRef(url);
  useEffect(() => { firstUrl.current = url; }, [url]);

  useEffect(() => {
    if (!browser) return;
    let live = true;
    const stop = browser.onState((next) => {
      if (next.name === name && next.instance === instance) setLatest(next);
    });
    browser.attach({ name, instance, ...(firstUrl.current === undefined ? {} : { url: firstUrl.current }) }).then(
      (next) => {
        if (!live) return;
        setFailed(undefined);
        setLatest(next);
      },
      (error: unknown) => { if (live) setFailed({ key, message: messageOf(error) }); },
    );
    return () => {
      live = false;
      stop();
    };
  }, [browser, name, instance, key, opening]);

  const state = latest?.name === name && latest.instance === instance ? latest : undefined;
  // The page behind the view says what went wrong, so the view makes way for it.
  const showing = !!state && !state.closed && !state.crashed && !state.error;

  useEffect(() => {
    const element = placeholder.current;
    if (!browser || !showing || !element) return;
    const ref = { name, instance };
    const clips = clippingAncestors(element);
    let sent = "";
    let frame = 0;
    // The view may have just closed; its state says so.
    const send = (layout: BrowserLayout): void => { browser.layout(ref, layout).catch(() => undefined); };
    const follow = (): void => {
      const layout = placement(element, clips);
      // The zoom changes the window pixels of the same CSS rectangle.
      const now = `${JSON.stringify(layout)}@${String(globalThis.devicePixelRatio)}`;
      if (now !== sent) {
        sent = now;
        send(layout);
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => {
      cancelAnimationFrame(frame);
      send({ x: 0, y: 0, width: 0, height: 0, visible: false });
    };
  }, [browser, placeholder, name, instance, showing]);

  const run = useCallback(
    async (command: BrowserCommand): Promise<void> => {
      if (!browser) throw new Error("This window can't show web pages.");
      try {
        await browser.command({ name, instance }, command);
      } catch (error) {
        throw new Error(messageOf(error), { cause: error });
      }
    },
    [browser, name, instance],
  );
  const reopen = useCallback(() => { setOpening((count) => count + 1); }, []);
  const failure = failed?.key === key ? failed.message : undefined;
  return useMemo(() => ({ supported: !!browser, state, failure, run, reopen }), [browser, state, failure, run, reopen]);
}
