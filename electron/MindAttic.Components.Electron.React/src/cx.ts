/** A class name value: falsy parts are skipped, so `cx("ma-btn", busy && "ma-btn--busy")` reads as it renders. */
export type ClassValue = string | false | null | undefined | 0;

/** Joins class names, skipping the falsy ones. */
export function cx(...parts: readonly ClassValue[]): string {
  let out = "";
  for (const part of parts) {
    if (!part) continue;
    out = out ? `${out} ${part}` : part;
  }
  return out;
}
