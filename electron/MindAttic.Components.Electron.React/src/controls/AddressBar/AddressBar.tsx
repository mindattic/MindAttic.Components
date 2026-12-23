import { useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { IconButton } from "../Button/IconButton.js";
import { Textbox } from "../Textbox/Textbox.js";
import { normalizeAddress } from "./normalizeAddress.js";

/** Segoe Fluent Icons glyphs. */
const GLYPH = { back: "\uE72B", forward: "\uE72A", reload: "\uE72C", stop: "\uE711", home: "\uE80F", lock: "\uE72E" } as const;

export type AddressBarAction = "back" | "forward" | "reload" | "stop" | "navigate" | "home";

export interface AddressBarProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  /** The page's address, shown while the person isn't typing one. */
  readonly url: string;
  /** Shows Stop instead of Reload. */
  readonly loading?: boolean;
  readonly canGoBack?: boolean;
  readonly canGoForward?: boolean;
  /** A button was pressed, or an address entered (`navigate`, with the address it means). */
  readonly onAction: (action: AddressBarAction, url?: string) => void;
  /** Shows the Home button. Default false. */
  readonly showHome?: boolean;
  /**
   * While set, every action is refused and this says why, e.g. "Navigation is locked while a run is going." It stops
   * the bar only, not the page's own links or automation.
   */
  readonly lockedReason?: string;
  /** A line under the bar, e.g. why an address was refused. */
  readonly notice?: ReactNode;
  /** Where text that isn't an address goes, with a `{query}` placeholder. Default: none, so it is read as an address. */
  readonly searchUrlTemplate?: string;
  /** The text box's accessible name. Default "Address". */
  readonly label?: string;
  /** Content after the address, e.g. an app's own buttons. */
  readonly actions?: ReactNode;
}

/** A browser's bar: back, forward, reload or stop, home, and the address to read or type. */
export function AddressBar({
  url,
  loading = false,
  canGoBack = false,
  canGoForward = false,
  onAction,
  showHome = false,
  lockedReason,
  notice,
  searchUrlTemplate,
  label = "Address",
  actions,
  className,
  ...rest
}: AddressBarProps) {
  // What the person is typing, and the address it replaced: a page that moves on once they have left the box wins.
  const [draft, setDraft] = useState<{ readonly text: string; readonly url: string }>();
  const [focused, setFocused] = useState(false);
  const [refused, setRefused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const text = draft && (focused || draft.url === url) ? draft.text : url;
  const locked = lockedReason !== undefined && lockedReason !== "";
  const line = locked && refused ? lockedReason : notice;

  const act = (action: AddressBarAction, target?: string): boolean => {
    setRefused(locked);
    if (locked) return false;
    onAction(action, target);
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") setDraft(undefined);
    if (event.key !== "Enter") return;
    const target = normalizeAddress(text, searchUrlTemplate);
    if (target !== undefined && act("navigate", target)) {
      setDraft(undefined);
      input.current?.blur();
    }
  };

  return (
    <div {...rest} className={cx("ma-addressbar", className)}>
      <div className="ma-addressbar__row">
        <IconButton icon={GLYPH.back} label="Back" disabled={!canGoBack} onClick={() => { act("back"); }} />
        <IconButton icon={GLYPH.forward} label="Forward" disabled={!canGoForward} onClick={() => { act("forward"); }} />
        {loading ? (
          <IconButton icon={GLYPH.stop} label="Stop" onClick={() => { act("stop"); }} />
        ) : (
          <IconButton icon={GLYPH.reload} label="Reload" onClick={() => { act("reload"); }} />
        )}
        {showHome && <IconButton icon={GLYPH.home} label="Home" onClick={() => { act("home"); }} />}
        <Textbox
          ref={input}
          type="text"
          inputMode="url"
          aria-label={label}
          autoComplete="off"
          spellCheck={false}
          fieldClassName="ma-addressbar__field"
          value={text}
          prefix={locked ? <span className="ma-icon" role="img" aria-label={lockedReason} title={lockedReason}>{GLYPH.lock}</span> : undefined}
          onValueChange={(next) => { setDraft({ text: next, url }); }}
          onFocus={(event) => {
            setFocused(true);
            event.currentTarget.select();
          }}
          onBlur={() => { setFocused(false); }}
          onKeyDown={onKeyDown}
        />
        {actions}
      </div>
      <div role="status" className="ma-addressbar__notice">{line}</div>
    </div>
  );
}
