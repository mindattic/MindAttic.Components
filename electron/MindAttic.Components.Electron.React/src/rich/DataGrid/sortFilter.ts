import { cellValue, columnType, compareCells, formatCell, type DataGridColumn } from "./columns.js";

export type SortDirection = "asc" | "desc";

export interface DataGridSort {
  readonly key: string;
  readonly direction: SortDirection;
}

/** Filter text per column key. Text columns match a substring; numbers and dates take a comparison (">5", "<=10"). */
export type DataGridFilters = Readonly<Record<string, string>>;

/** A header click: unsorted, then ascending, then descending, then unsorted again. */
export function nextSort(current: DataGridSort | undefined, key: string): DataGridSort | undefined {
  if (current?.key !== key) return { key, direction: "asc" };
  return current.direction === "asc" ? { key, direction: "desc" } : undefined;
}

const COMPARISON = /^(<=|>=|<>|!=|<|>|=)\s*(.*)$/;

function compareTo(op: string, diff: number): boolean {
  switch (op) {
    case "<":
      return diff < 0;
    case "<=":
      return diff <= 0;
    case ">":
      return diff > 0;
    case ">=":
      return diff >= 0;
    case "<>":
    case "!=":
      return diff !== 0;
    default:
      return diff === 0;
  }
}

/** Whether one cell passes its column's filter text. */
export function matchesCellFilter<R>(column: DataGridColumn<R>, value: unknown, filter: string): boolean {
  const text = filter.trim();
  if (text === "") return true;
  const type = columnType(column);
  if (type === "boolean") {
    const want = /^(y|yes|true|1|on|checked)$/i.test(text) ? true : /^(n|no|false|0|off|unchecked)$/i.test(text) ? false : undefined;
    if (want !== undefined) return Boolean(value) === want;
  }
  if (type === "number" || type === "date") {
    const match = COMPARISON.exec(text);
    const op = match ? match[1]! : "=";
    const operand = (match ? match[2]! : text).trim();
    const target = type === "number" ? Number(operand) : new Date(operand).getTime();
    if (operand !== "" && !Number.isNaN(target) && value != null && value !== "") {
      const own = type === "number" ? Number(value) : new Date(value as string | number | Date).getTime();
      if (Number.isNaN(own)) return false;
      if (match || type === "number") return compareTo(op, own - target);
    }
  }
  return formatCell(column, value).toLowerCase().includes(text.toLowerCase());
}

/**
 * The indices into `rows` that pass every column filter, in the sort order (stable: equal rows keep their order).
 * DataGrid keeps the rows themselves untouched and shows them through these indices.
 */
export function sortFilterRows<R>(
  rows: readonly R[],
  columns: readonly DataGridColumn<R>[],
  sort: DataGridSort | undefined,
  filters: DataGridFilters | undefined,
): number[] {
  const active = filters ? columns.filter((c) => c.filterable !== false && (filters[c.key] ?? "").trim() !== "") : [];
  const indices: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (active.every((c) => matchesCellFilter(c, cellValue(c, row), filters![c.key]!))) indices.push(i);
  }
  const column = sort ? columns.find((c) => c.key === sort.key) : undefined;
  if (!column || !sort) return indices;
  const values = new Map(indices.map((i) => [i, cellValue(column, rows[i]!)]));
  const sign = sort.direction === "asc" ? 1 : -1;
  return indices.sort((a, b) => sign * compareCells(column, values.get(a), values.get(b)) || a - b);
}
