import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Checkbox } from "../../controls/Checkbox/Checkbox.js";
import { NumberBox } from "../../controls/NumberBox/NumberBox.js";
import { Select } from "../../controls/Select/Select.js";
import { Textbox } from "../../controls/Textbox/Textbox.js";
import { columnType, type DataGridColumn } from "./columns.js";

export interface CellEditorProps<R> {
  readonly column: DataGridColumn<R>;
  readonly row: R;
  /** The value being edited. */
  readonly value: unknown;
  /** Called with the new value on Enter, a blur or a pick (select and boolean). */
  readonly onCommit: (value: unknown) => void;
  /** Called on Esc. */
  readonly onCancel: () => void;
}

/** A date for an editor box: "YYYY-MM-DD HH:mm" in local time, or the value as text when it is not a date. */
function dateText(value: unknown): string {
  const date = value instanceof Date ? value : typeof value === "string" || typeof value === "number" ? new Date(value) : undefined;
  if (!date || Number.isNaN(date.getTime())) return value == null ? "" : String(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Parses edited date text back into the shape the cell held (Date, epoch ms or text); undefined when unparsable. */
function parseDate(text: string, previous: unknown): unknown {
  const date = new Date(text.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return undefined;
  if (previous instanceof Date) return date;
  if (typeof previous === "number") return date.getTime();
  return date.toISOString();
}

/**
 * The inline editor for a DataGrid cell, by column type, from the core inputs: Textbox (text, and dates typed as
 * "YYYY-MM-DD HH:mm"), NumberBox, Checkbox and Select. It takes focus when it opens; Enter commits, Esc cancels and
 * leaving the cell commits.
 */
export function CellEditor<R>({ column, value, onCommit, onCancel }: CellEditorProps<R>) {
  const type = columnType(column);
  const [text, setText] = useState(() => (type === "date" ? dateText(value) : value == null ? "" : String(value)));
  const [number, setNumber] = useState<number | null>(() => (typeof value === "number" ? value : value == null || value === "" ? null : Number(value)));
  const done = useRef(false);
  const root = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    root.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, []);

  const commit = (next: unknown) => {
    if (done.current) return;
    done.current = true;
    onCommit(next);
  };
  const cancel = () => {
    if (done.current) return;
    done.current = true;
    onCancel();
  };
  const current = () => {
    if (type === "number") return number;
    if (type === "date") return parseDate(text, value) ?? value;
    return text;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    } else if (event.key === "Enter" && type !== "select") {
      event.preventDefault();
      commit(current());
    }
  };

  const label = typeof column.header === "string" ? column.header : column.key;
  let input;
  if (type === "boolean") {
    input = <Checkbox aria-label={label} defaultChecked={Boolean(value)} onCheckedChange={(checked) => commit(checked)} />;
  } else if (type === "select") {
    input = <Select aria-label={label} options={column.options ?? []} defaultValue={value} onValueChange={(next) => commit(next)} />;
  } else if (type === "number") {
    input = <NumberBox aria-label={label} value={number} onValueChange={setNumber} />;
  } else {
    input = <Textbox aria-label={label} value={text} onValueChange={setText} />;
  }

  return (
    <div
      ref={root}
      className="ma-datagrid__editor"
      onKeyDown={onKeyDown}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onBlur={(event) => {
        if (type === "select" || root.current?.contains(event.relatedTarget as Node | null)) return;
        commit(type === "boolean" ? value : current());
      }}
    >
      {input}
    </div>
  );
}
