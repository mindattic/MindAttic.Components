import { useEffect, useId, useState, type ComponentPropsWithRef, type MouseEvent, type ReactNode } from "react";
import type { MindatticWindowApi } from "@mindattic/electron-bridge";
import { cx } from "../../cx.js";
import { usePlatform } from "../../platform/usePlatform.js";

/** Segoe Fluent Icons caption glyphs: ChromeMinimize, ChromeMaximize, ChromeRestore and ChromeClose. */
const MINIMIZE = "";
const MAXIMIZE = "";
const RESTORE = "";
const CLOSE = "";

/** What a double-click on these does not count as a double-click on the bar. */
const INTERACTIVE = "button, a, input, select, textarea, [role='menubar'], [role='menuitem'], [tabindex]";

export interface TitleBarProps extends Omit<ComponentPropsWithRef<"header">, "title"> {
  /** The window title. */
  readonly title?: ReactNode;
  /** The app icon before the title: a glyph from the icon font or any element. */
  readonly icon?: ReactNode;
  /** The menu slot after the title (a Menu bar); it takes clicks instead of dragging. */
  readonly menu?: ReactNode;
  /** Content before the caption buttons (search, account, actions); it takes clicks instead of dragging. */
  readonly actions?: ReactNode;
  /** Show the minimize button. Default true. */
  readonly minimizable?: boolean;
  /** Show the maximize/restore button and maximize on double-click. Default true. */
  readonly maximizable?: boolean;
  /** Show the close button. Default true. */
  readonly closable?: boolean;
  /** Called instead of closing the window, e.g. to ask about unsaved work first. */
  readonly onCloseRequest?: () => void;
  /** The window API; default the ShellApi's window. Without one (a browser) no caption buttons show. */
  readonly windowApi?: MindatticWindowApi;
}

/**
 * The frameless window's title bar: the bar drags the window, a double-click on it maximizes or restores, and the
 * Windows-sized caption buttons minimize, maximize/restore (the glyph follows the window's state) and close through
 * the ShellApi's window, shown only with its windowControls capability. The menu and actions slots stay clickable.
 */
export function TitleBar({
  title,
  icon,
  menu,
  actions,
  minimizable = true,
  maximizable = true,
  closable = true,
  onCloseRequest,
  windowApi,
  className,
  onDoubleClick,
  children,
  ...rest
}: TitleBarProps) {
  const shell = usePlatform();
  const api = windowApi ?? (shell.capabilities.windowControls ? shell.window : undefined);
  const [maximized, setMaximized] = useState(false);
  const titleId = useId();

  useEffect(() => {
    if (!api) return;
    let live = true;
    void api.isMaximized().then((value) => {
      if (live) setMaximized(value);
    });
    const off = api.onMaximizedChange(setMaximized);
    return () => {
      live = false;
      off();
    };
  }, [api]);

  const toggleMaximize = () => {
    if (api) void api.toggleMaximize().then(setMaximized);
  };

  const onBarDoubleClick = (event: MouseEvent<HTMLElement>) => {
    onDoubleClick?.(event);
    if (event.defaultPrevented || !maximizable) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;
    toggleMaximize();
  };

  return (
    <header
      {...rest}
      className={cx("ma-titlebar", maximized && "ma-titlebar--maximized", className)}
      aria-labelledby={title != null ? titleId : undefined}
      onDoubleClick={onBarDoubleClick}
    >
      {icon != null && (
        <span className="ma-titlebar__icon ma-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {title != null && (
        <span id={titleId} className="ma-titlebar__title">
          {title}
        </span>
      )}
      {menu != null && <div className="ma-titlebar__menu ma-titlebar__no-drag">{menu}</div>}
      <div className="ma-titlebar__fill">{children}</div>
      {actions != null && <div className="ma-titlebar__actions ma-titlebar__no-drag">{actions}</div>}
      {api && (minimizable || maximizable || closable) && (
        <div className="ma-titlebar__captions ma-titlebar__no-drag" role="group" aria-label="Window">
          {minimizable && (
            <button type="button" className="ma-titlebar__caption ma-icon" aria-label="Minimize" title="Minimize" onClick={() => void api.minimize()}>
              {MINIMIZE}
            </button>
          )}
          {maximizable && (
            <button
              type="button"
              className="ma-titlebar__caption ma-icon"
              aria-label={maximized ? "Restore" : "Maximize"}
              title={maximized ? "Restore" : "Maximize"}
              onClick={toggleMaximize}
            >
              {maximized ? RESTORE : MAXIMIZE}
            </button>
          )}
          {closable && (
            <button
              type="button"
              className="ma-titlebar__caption ma-titlebar__caption--close ma-icon"
              aria-label="Close"
              title="Close"
              onClick={() => (onCloseRequest ? onCloseRequest() : void api.close())}
            >
              {CLOSE}
            </button>
          )}
        </div>
      )}
    </header>
  );
}
