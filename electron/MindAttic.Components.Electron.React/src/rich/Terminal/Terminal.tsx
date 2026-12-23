import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal as XTerm, type ITerminalOptions } from "@xterm/xterm";
import { onThemeChange } from "@mindattic/electron-tokens";
import { useEffect, useImperativeHandle, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type Ref } from "react";
import { IconButton } from "../../controls/Button/IconButton.js";
import { cx } from "../../cx.js";
import { platform } from "../../platform/usePlatform.js";
import { copyText } from "../../services/copyText.js";
import { readTerminalTheme } from "./xtermTheme.js";

export interface TerminalSize {
  readonly cols: number;
  readonly rows: number;
}

export interface TerminalHandle {
  /** Writes output (text with ANSI sequences, or bytes) to the screen. */
  write(data: string | Uint8Array): void;
  writeln(data: string): void;
  /** Clears the scrollback, keeping the prompt line. */
  clear(): void;
  /** Clears everything and resets the terminal's modes. */
  reset(): void;
  focus(): void;
  /** Opens the find bar, searching `text` when given. */
  find(text?: string): void;
  /** Finds the next (or previous) match; answers whether one was found. */
  findNext(text: string, backwards?: boolean): boolean;
  /** Refits the columns and rows to the element now. */
  fit(): void;
  /** The current columns and rows. */
  readonly size: TerminalSize;
  /** The xterm.js instance, for anything the handle doesn't cover; null before mount. */
  readonly xterm: XTerm | null;
}

export interface TerminalProps extends Omit<ComponentPropsWithRef<"div">, "children" | "onResize" | "onInput"> {
  /** Receives write, clear, focus, find and the rest. */
  readonly handle?: Ref<TerminalHandle>;
  /** Keystrokes and pasted text, to send to the backend's input. */
  readonly onInput?: (data: string) => void;
  /** Called after every refit with the new columns and rows, to send to the backend's resize. */
  readonly onSizeChange?: (size: TerminalSize) => void;
  /** The title the running program set (OSC 0/2). */
  readonly onTitleChange?: (title: string) => void;
  /** A clicked link's URL; default opens it outside the app. */
  readonly onLink?: (url: string) => void;
  /** Turns on xterm's screen-reader mode (an accessible live buffer); off by default since it costs speed. */
  readonly screenReaderMode?: boolean;
  /** Font size in px; default 13. */
  readonly fontSize?: number;
  /** Lines kept above the screen; default 5000. */
  readonly scrollback?: number;
  /** Any other xterm.js option, applied at creation. Theme, font family and the props above win over it. */
  readonly options?: ITerminalOptions;
  /** The accessible name; default "Terminal". */
  readonly label?: string;
}

/**
 * A terminal on xterm.js: coloured from the --ma-* tokens and recoloured on theme switches, refit to its element
 * whenever that resizes, links opened outside the app, copy (Ctrl+Shift+C, or Ctrl+C with a selection), paste
 * (Ctrl+V, Ctrl+Shift+V) and a find bar (Ctrl+Shift+F). Give it a height; bind it to a backend with
 * useTerminalSession.
 */
export function Terminal({
  handle,
  onInput,
  onSizeChange,
  onTitleChange,
  onLink,
  screenReaderMode = false,
  fontSize = 13,
  scrollback = 5000,
  options,
  label = "Terminal",
  className,
  ...rest
}: TerminalProps) {
  const host = useRef<HTMLDivElement>(null);
  const xterm = useRef<XTerm | null>(null);
  const fitter = useRef<FitAddon | null>(null);
  const search = useRef<SearchAddon | null>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(true);
  const callbacks = useRef({ onInput, onSizeChange, onTitleChange, onLink });
  callbacks.current = { onInput, onSizeChange, onTitleChange, onLink };

  useEffect(() => {
    const element = host.current!;
    const term = new XTerm({
      allowProposedApi: true,
      cursorBlink: true,
      ...options,
      fontFamily: getComputedStyle(element).getPropertyValue("--ma-font-mono").trim() || options?.fontFamily || 'ui-monospace, "Cascadia Mono", Consolas, monospace',
      fontSize,
      scrollback,
      screenReaderMode,
      theme: readTerminalTheme(element),
    });
    const fit = new FitAddon();
    const find = new SearchAddon();
    term.loadAddon(fit);
    term.loadAddon(find);
    term.loadAddon(
      new WebLinksAddon((event, url) => {
        event.preventDefault();
        (callbacks.current.onLink ?? openOutside)(url);
      }),
    );
    term.open(element);
    xterm.current = term;
    fitter.current = fit;
    search.current = find;

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown" || !event.ctrlKey || event.altKey || event.metaKey) return true;
      const key = event.key.toLowerCase();
      if (key === "c" && (event.shiftKey || term.hasSelection())) {
        if (term.hasSelection()) void copyText(term.getSelection());
        if (!event.shiftKey) term.clearSelection();
        event.preventDefault();
        return false;
      }
      if (key === "v") return false;
      if (key === "f" && event.shiftKey) {
        event.preventDefault();
        setFindOpen(true);
        const selection = term.getSelection();
        if (selection && !selection.includes("\n")) setQuery(selection);
        requestAnimationFrame(() => findInput.current?.select());
        return false;
      }
      return true;
    });

    const subscriptions = [
      term.onData((data) => callbacks.current.onInput?.(data)),
      term.onResize(({ cols, rows }) => callbacks.current.onSizeChange?.({ cols, rows })),
      term.onTitleChange((title) => callbacks.current.onTitleChange?.(title)),
    ];

    const refit = () => {
      if (element.clientWidth > 0 && element.clientHeight > 0) fit.fit();
    };
    let frame = 0;
    const resize =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(refit);
          });
    resize?.observe(element);
    refit();
    callbacks.current.onSizeChange?.({ cols: term.cols, rows: term.rows });

    const stopTheme = onThemeChange(() => {
      term.options.theme = readTerminalTheme(element);
    });

    return () => {
      stopTheme();
      cancelAnimationFrame(frame);
      resize?.disconnect();
      subscriptions.forEach((subscription) => subscription.dispose());
      term.dispose();
      xterm.current = null;
      fitter.current = null;
      search.current = null;
    };
    // The terminal is created once; the props below are applied live by the next effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const term = xterm.current;
    if (!term) return;
    term.options.fontSize = fontSize;
    term.options.scrollback = scrollback;
    term.options.screenReaderMode = screenReaderMode;
    fitter.current?.fit();
  }, [fontSize, scrollback, screenReaderMode]);

  const findNext = (text: string, backwards = false): boolean => {
    const addon = search.current;
    if (!addon || !text) return false;
    const options = { decorations: decorations(host.current) };
    const hit = backwards ? addon.findPrevious(text, options) : addon.findNext(text, options);
    setFound(hit);
    return hit;
  };

  useImperativeHandle(
    handle,
    () => ({
      write: (data) => xterm.current?.write(data),
      writeln: (data) => xterm.current?.writeln(data),
      clear: () => xterm.current?.clear(),
      reset: () => xterm.current?.reset(),
      focus: () => xterm.current?.focus(),
      find(text) {
        setFindOpen(true);
        if (text !== undefined) {
          setQuery(text);
          findNext(text);
        }
        requestAnimationFrame(() => findInput.current?.select());
      },
      findNext,
      fit: () => fitter.current?.fit(),
      get size() {
        return { cols: xterm.current?.cols ?? 0, rows: xterm.current?.rows ?? 0 };
      },
      get xterm() {
        return xterm.current;
      },
    }),
    // findNext reads only refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const closeFind = () => {
    setFindOpen(false);
    search.current?.clearDecorations();
    xterm.current?.focus();
  };

  const onFindKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      findNext(query, event.shiftKey);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeFind();
    }
  };

  return (
    <div {...rest} className={cx("ma-terminal", className)} role="group" aria-label={label}>
      <div ref={host} className="ma-terminal__screen" />
      {findOpen && (
        <div className="ma-terminal__find" role="search">
          <input
            ref={findInput}
            className={cx("ma-terminal__find-input", !found && "ma-terminal__find-input--missing")}
            type="search"
            aria-label="Find in terminal"
            placeholder="Find"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              findNext(event.target.value);
            }}
            onKeyDown={onFindKey}
          />
          <IconButton size="sm" icon="↑" label="Previous match (Shift+Enter)" onClick={() => findNext(query, true)} />
          <IconButton size="sm" icon="↓" label="Next match (Enter)" onClick={() => findNext(query)} />
          <IconButton size="sm" icon="✕" label="Close find (Escape)" onClick={closeFind} />
        </div>
      )}
    </div>
  );
}

function openOutside(url: string): void {
  platform().openExternal(url);
}

/** Match highlights in the warn token, the active one in the accent. */
function decorations(element: Element | null) {
  const style = element ? getComputedStyle(element) : undefined;
  const token = (name: string, otherwise: string) => style?.getPropertyValue(`--ma-${name}`).trim() || otherwise;
  const warn = token("warn", "#e5c07b");
  const accent = token("accent", "#3794ff");
  return {
    matchBackground: toHex(warn, "#e5c07b"),
    matchOverviewRuler: toHex(warn, "#e5c07b"),
    activeMatchBackground: toHex(accent, "#3794ff"),
    activeMatchColorOverviewRuler: toHex(accent, "#3794ff"),
  };
}

/** xterm's decorations take #RRGGBB only. */
function toHex(color: string, otherwise: string): string {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  if (/^#[0-9a-f]{3}$/i.test(color)) return `#${[...color.slice(1)].map((c) => c + c).join("")}`;
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(color);
  if (!rgb) return otherwise;
  return `#${[rgb[1], rgb[2], rgb[3]].map((v) => Math.round(Number(v)).toString(16).padStart(2, "0")).join("")}`;
}
