// Address changes Blazor does not report: a plain same-page <a href="#/..."> link moves the fragment without raising
// NavigationManager.LocationChanged. Blazor takes the link's click itself and pushes the new address with
// history.pushState, which raises no hashchange, so the address is also read after every link click; an address
// set any other way (location.hash, a link Blazor leaves to the browser) arrives through hashchange. Loaded by
// MaJsModule as "navigation"; MaNavigator listens through it.

/** The DotNetObjectReference Blazor passes for a .NET object. */
export interface DotNetObject {
  invokeMethodAsync(method: string, ...args: unknown[]): Promise<unknown>;
}

/** Stops a listener started by listenFragment. */
export interface Listener {
  dispose(): void;
}

/** Calls <method>(href) on <target> each time the address changes by a link or a fragment change, until disposed. */
export function listenFragment(target: DotNetObject, method: string): Listener {
  let last = location.href;
  const report = (): void => {
    if (location.href === last) return;
    last = location.href;
    void target.invokeMethodAsync(method, last);
  };
  // On window, so it runs after Blazor's own click handler on the document has moved the address.
  const onClick = (event: MouseEvent): void => {
    if (event.target instanceof Element && event.target.closest("a[href]")) setTimeout(report);
  };
  const onPopState = (): void => {
    last = location.href;
  };
  window.addEventListener("click", onClick);
  window.addEventListener("hashchange", report);
  window.addEventListener("popstate", onPopState);
  return {
    dispose: () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("hashchange", report);
      window.removeEventListener("popstate", onPopState);
    },
  };
}
