import { cellValue, formatCell, type DataGridColumn } from "./columns.js";

/** A cell by its place in the shown rows and columns. */
export interface CellPosition {
  readonly row: number;
  readonly column: number;
}

/** A value holding a tab, a line break or a leading quote is quoted, as spreadsheets do, so it stays in one cell when pasted. */
function field(text: string): string {
  return /[\t\r\n]|^"/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function line<R>(row: R, columns: readonly DataGridColumn<R>[]): string {
  return columns.map((column) => field(formatCell(column, cellValue(column, row)))).join("\t");
}

/** The rows as text to copy: one line a row, the cells' text separated by tabs, in the columns' order. */
export function rowsToText<R>(rows: readonly R[], columns: readonly DataGridColumn<R>[]): string {
  return rows.map((row) => line(row, columns)).join("\r\n");
}

/**
 * The cells from `from` to `to` in reading order, as a text selection dragged across them covers: the first row from
 * its cell on, whole rows between, the last row up to its cell.
 */
export function spanToText<R>(rows: readonly R[], columns: readonly DataGridColumn<R>[], from: CellPosition, to: CellPosition): string {
  return rows
    .slice(from.row, to.row + 1)
    .map((row, i) => line(row, columns.slice(i === 0 ? from.column : 0, from.row + i === to.row ? to.column + 1 : undefined)))
    .join("\r\n");
}

/** The rendered cells under `root` that `range` covers some text of, in reading order. */
export function cellsInRange(root: HTMLElement, range: Range): CellPosition[] {
  const found: CellPosition[] = [];
  for (const cell of root.querySelectorAll<HTMLElement>("[data-index] > [data-column]")) {
    if (!range.intersectsNode(cell)) continue;
    // A triple click's range ends at the start of the next cell, so only cells with text inside it count.
    const part = root.ownerDocument.createRange();
    part.selectNodeContents(cell);
    if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) part.setStart(range.startContainer, range.startOffset);
    if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) part.setEnd(range.endContainer, range.endOffset);
    if (part.toString() === "") continue;
    found.push({ row: Number(cell.parentElement!.dataset["index"]), column: Number(cell.dataset["column"]) });
  }
  return found.sort((a, b) => a.row - b.row || a.column - b.column);
}
