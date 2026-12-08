import type { ListOption } from "../../primitives/Listbox.js";

/** Picks the input: Textbox, NumberBox, Toggle or Select. */
export type PropertyType = "text" | "number" | "boolean" | "select";

export interface PropertyDescriptor {
  /** The object's field. */
  readonly key: string;
  /** Default the key in words ("maxRetries" shows "Max retries"). */
  readonly label?: string;
  /** Properties group under their category, in first-seen order. Default "General". */
  readonly category?: string;
  /** Default inferred from the value (number, boolean, else text). */
  readonly type?: PropertyType;
  /** Help shown under the input. */
  readonly description?: string;
  /** Shown but disabled. */
  readonly readOnly?: boolean;
  /** For "select". */
  readonly options?: readonly ListOption<unknown>[];
  /** For "number". */
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}

export interface ResolvedProperty extends PropertyDescriptor {
  readonly label: string;
  readonly category: string;
  readonly type: PropertyType;
}

export interface PropertyCategory {
  readonly category: string;
  readonly properties: readonly ResolvedProperty[];
}

export const DEFAULT_CATEGORY = "General";

/** "maxRetries", "max_retries" and "max-retries" all read "Max retries". */
export function humanizeKey(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function inferType(value: unknown): PropertyType {
  return typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "text";
}

/** A schema from the object itself: one text, number or boolean property per primitive field, in field order. */
export function inferSchema(value: object): PropertyDescriptor[] {
  return Object.entries(value)
    .filter(([, v]) => v == null || ["string", "number", "boolean"].includes(typeof v))
    .map(([key, v]) => ({ key, type: inferType(v) }));
}

/** Fills each descriptor's defaults (label, category, type from the object's value). Without a schema, infers one. */
export function resolveSchema(value: object, schema?: readonly PropertyDescriptor[]): ResolvedProperty[] {
  const record = value as Record<string, unknown>;
  return (schema ?? inferSchema(value)).map((d) => ({
    ...d,
    label: d.label ?? humanizeKey(d.key),
    category: d.category ?? DEFAULT_CATEGORY,
    type: d.type ?? (d.options ? "select" : inferType(record[d.key])),
  }));
}

/** Properties grouped by category, categories and properties in first-seen order. */
export function groupByCategory(properties: readonly ResolvedProperty[]): PropertyCategory[] {
  const groups = new Map<string, ResolvedProperty[]>();
  for (const p of properties) {
    const list = groups.get(p.category);
    if (list) list.push(p);
    else groups.set(p.category, [p]);
  }
  return [...groups].map(([category, list]) => ({ category, properties: list }));
}

/** Whether a property matches the search text (label, key, category or description, ignoring case). */
export function matchesPropertySearch(property: ResolvedProperty, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  return [property.label, property.key, property.category, property.description ?? ""].some((s) => s.toLowerCase().includes(q));
}
