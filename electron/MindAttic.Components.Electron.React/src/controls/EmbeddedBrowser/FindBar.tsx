import type { BrowserCommand, BrowserFind } from "@mindattic/electron-bridge";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { IconButton } from "../Button/IconButton.js";
import { Textbox } from "../Textbox/Textbox.js";

/** Segoe Fluent Icons glyphs. */
const GLYPH = { previous: "\uE70E", next: "\uE70D", close: "\uE711" } as const;
/** The longest text Main looks for. */
const MAX_LENGTH = 1000;

export interface FindBarProps {
  readonly find: BrowserFind;
  readonly run: (command: BrowserCommand) => Promise<void>;
}

/** EmbeddedBrowser's find row: searches as the person types; Enter and Shift+Enter step, Escape closes. */
export function FindBar({ find, run }: FindBarProps) {
  const [text, setText] = useState(find.text);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [find.request]);

  // A command fails only when the view has just closed; its state says so.
  const send = (command: BrowserCommand): void => { run(command).catch(() => undefined); };
  const step = (forward: boolean): void => { if (text !== "") send({ type: "find", text, forward }); };
  const close = (): void => {
    run({ type: "stopFind" }).then(() => run({ type: "focus" })).catch(() => undefined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") close();
    // Enter on one of the buttons presses it.
    else if (event.key === "Enter" && event.target === input.current) step(!event.shiftKey);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  // The count belongs to the text last looked for, not to what is typed since.
  const matches = text !== "" && text === find.text ? find.matches : undefined;
  let count = "";
  if (matches === 0) count = "No matches";
  else if (matches !== undefined) count = `${String(find.active)} of ${String(matches)}`;

  return (
    <div role="search" aria-label="Find in page" className="ma-findbar" onKeyDown={onKeyDown}>
      <Textbox
        ref={input}
        aria-label="Find in page"
        placeholder="Find in page"
        autoComplete="off"
        spellCheck={false}
        maxLength={MAX_LENGTH}
        fieldClassName="ma-findbar__field"
        value={text}
        onValueChange={(next) => {
          setText(next);
          send({ type: "find", text: next });
        }}
      />
      <span role="status" className="ma-findbar__count">{count}</span>
      <IconButton icon={GLYPH.previous} label="Previous match" disabled={!matches} onClick={() => { step(false); }} />
      <IconButton icon={GLYPH.next} label="Next match" disabled={!matches} onClick={() => { step(true); }} />
      <IconButton icon={GLYPH.close} label="Close find bar" onClick={close} />
    </div>
  );
}
