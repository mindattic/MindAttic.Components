import type { ReactNode } from "react";
import type { ListOption } from "../../primitives/Listbox.js";

/** What a column holds: it picks the sort order, the filter syntax and (when editable) the input. */
export type DataGridColumnType = "text" | "number" | "boolean" | "date" | "select";

export interface DataGridColumn<R> {
  /** Unique among the columns; also the row field read when `value` is not given. */
  readonly key: string;
  readonly header: ReactNode;
  /** Default "text". */
  readonly type?: DataGridColumnType;
  /** The cell's value. Default `row[key]`. */
  readonly value?: (row: R) => unknown;
  /** The cell's content. Default the formatted value (a check mark for booleans). */
  readonly render?: (row: R, value: unknown) => ReactNode;
  /** The value as text, for the cell, filtering and copying. Default by type. */
  readonly format?: (value: unknown) => string;
  /** Orders two values. Default by type. */
  readonly compare?: (a: unknown, b: unknown) => number;
  /** For "select" columns: the choices and the labels shown for their values. */
  readonly options?: readonly ListOption<unknown>[];
  /** Width in px. Default 150. */
  readonly width?: number;
  /** The narrowest a resize may make it. Default 48. */
  readonly minWidth?: number;
  /** Default "end" for numbers, "center" for booleans, "start" otherwise. */
  readonly align?: "start" | "center" | "end";
  /** Default true. */
  readonly sortable?: boolean;
  /** Default true. */
  readonly filterable?: boolean;
  /** Default true. */
  readonly resizable?: boolean;
  /** Edit cells inline (Enter or F2) with the input for the type; true or a test per row. Default false. */
  readonly editable?: boolean | ((row: R) => boolean);
}

export const DEFAULT_COLUMN_WIDTH = 150;
export const DEFAULT_MIN_COLUMN_WIDTH = 48;

export function columnType<R>(column: DataGridColumn<R>): DataGridColumnType {
  return column.type ?? "text";
}

export function cellValue<R>(column: DataGridColumn<R>, row: R): unknown {
  return column.value ? column.value(row) : (row as Record<string, unknown>)[column.key];
}

export function columnAlign<R>(column: DataGridColumn<R>): "start" | "center" | "end" {
  if (column.align) return column.align;
  const type = columnType(column);
  return type === "number" ? "end" : type === "boolean" ? "center" : "start";
}

function toDate(value: unknown): Date | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value;
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
  }
  return undefined;
}

/** The cell's text: the column's own format, else by type (dates local, booleans Yes/No, select by option label). */
export function formatCell<R>(column: DataGridColumn<R>, value: unknown): string {
  if (column.format) return column.format(value);
  if (value == null) return "";
  switch (columnType(column)) {
    case "number":
      return typeof value === "number" ? value.toLocaleString() : String(value);
    case "boolean":
      return value ? "Yes" : "No";
    case "date":
      return toDate(value)?.toLocaleString() ?? String(value);
    case "select":
      return column.options?.find((o) => Object.is(o.value, value))?.label ?? String(value);
    default:
      return String(value);
  }
}

/** Orders two cell values by the column's type; empty values sort last. */
export function compareCells<R>(column: DataGridColumn<R>, a: unknown, b: unknown): number {
  if (column.compare) return column.compare(a, b);
  const aEmpty = a == null || a === "";
  const bEmpty = b == null || b === "";
  if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
  switch (columnType(column)) {
    case "number":
      return Number(a) - Number(b);
    case "boolean":
      return Number(Boolean(a)) - Number(Boolean(b));
    case "date":
      return (toDate(a)?.getTime() ?? 0) - (toDate(b)?.getTime() ?? 0);
    case "select":
      return formatCell(column, a).localeCompare(formatCell(column, b), undefined, { numeric: true, sensitivity: "base" });
    default:
      return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
  }
}

export function isEditable<R>(column: DataGridColumn<R>, row: R): boolean {
  return typeof column.editable === "function" ? column.editable(row) : column.editable === true;
}
