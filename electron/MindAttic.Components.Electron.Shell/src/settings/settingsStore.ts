import type { BridgeContextValue } from "@mindattic/electron-react";
import type { ReactNode } from "react";
import type { SettingsContribution } from "../contributions.js";
import type { Registered, Registry } from "../registry.js";

/**
 * Where a settings section keeps its values: "local" (this machine's localStorage, never for a secret) or the backend,
 * which publishes them as one object keyed by setting key at `statePath` and saves one through `method`
 * with params { key, value }.
 */
export type SettingsStorage = "local" | { readonly method: string; readonly statePath: string };

/** What every field has. */
interface FieldBase<T> {
  /** Unique across every section; useSetting(key) reads it. */
  readonly key: string;
  readonly label: string;
  readonly description?: string;
  readonly default: T;
  /** An empty value is an error. */
  readonly required?: boolean;
  /** Kept out of local storage and out of diagnostics. */
  readonly secret?: boolean;
  /** A message when the value is not acceptable, else undefined. */
  readonly validate?: (value: T) => string | undefined;
}

export interface StringField extends FieldBase<string> {
  readonly type: "string";
  readonly placeholder?: string;
}

export interface TextField extends FieldBase<string> {
  readonly type: "text";
  readonly placeholder?: string;
}

export interface NumberField extends FieldBase<number> {
  readonly type: "number";
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
}

export interface BooleanField extends FieldBase<boolean> {
  readonly type: "boolean";
}

export interface EnumField extends FieldBase<string> {
  readonly type: "enum";
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

export interface PathField extends FieldBase<string> {
  readonly type: "path";
  /** Pick a folder instead of a file. */
  readonly directory?: boolean;
  readonly filters?: readonly { readonly name: string; readonly extensions: readonly string[] }[];
}

/** What a custom field's render receives. */
export interface CustomFieldProps<T = unknown> {
  readonly value: T;
  readonly setValue: (value: T) => void;
  readonly error?: string;
  /** The FormRow control id, for the rendered input. */
  readonly id: string;
}

/** The escape hatch: any input, still stored, validated and read through useSetting. */
export interface CustomField<T = unknown> extends FieldBase<T> {
  readonly type: "custom";
  readonly render: (props: CustomFieldProps<T>) => ReactNode;
}

export type SettingField = StringField | TextField | NumberField | BooleanField | EnumField | PathField | CustomField;

/** A field with the section that holds it. */
export interface RegisteredField {
  readonly field: SettingField;
  readonly section: Registered<SettingsContribution>;
}

/** Thrown at startup when a settings contribution breaks a rule (a duplicate key, a secret stored locally). */
export class SettingsError extends Error {
  override readonly name = "SettingsError";
}

/** Every field by key. Throws SettingsError naming the sources for a duplicate key or a secret in a local section. */
export function settingFields(registry: Registry): Map<string, RegisteredField> {
  const fields = new Map<string, RegisteredField>();
  for (const section of registry.settings) {
    for (const field of section.fields ?? []) {
      const earlier = fields.get(field.key);
      if (earlier) {
        throw new SettingsError(
          `Duplicate setting key "${field.key}": in section "${earlier.section.id}" from ${earlier.section.source} and in section "${section.id}" from ${section.source}.`,
        );
      }
      if (field.secret && (section.storage ?? "local") === "local") {
        throw new SettingsError(
          `Setting "${field.key}" in section "${section.id}" from ${section.source} is secret; store its section on the backend, not locally.`,
        );
      }
      fields.set(field.key, { field, section });
    }
  }
  return fields;
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
}

/** The field's error for `value`, or undefined when it is acceptable. */
export function validateSetting(field: SettingField, value: unknown): string | undefined {
  if (field.required && isEmpty(value)) return `${field.label} is required.`;
  if (field.type === "number") {
    if (typeof value !== "number" || Number.isNaN(value)) return `${field.label} must be a number.`;
    if (field.min !== undefined && value < field.min) return `${field.label} must be at least ${String(field.min)}.`;
    if (field.max !== undefined && value > field.max) return `${field.label} must be at most ${String(field.max)}.`;
  }
  if (field.type === "enum" && !field.options.some((option) => option.value === value))
    return `${field.label} must be one of the listed choices.`;
  return (field.validate as ((value: unknown) => string | undefined) | undefined)?.(value);
}

const LOCAL_PREFIX = "ma-settings.";

/** The values behind useSetting: local ones in localStorage, backend ones in the Bridge's state mirror. */
export interface SettingsStore {
  readonly fields: ReadonlyMap<string, RegisteredField>;
  /** The saved value, or the field's default. Throws for an unknown key. */
  get(key: string, bridge?: BridgeContextValue): unknown;
  subscribe(key: string, listener: () => void, bridge?: BridgeContextValue): () => void;
  /** Validates and saves; resolves the error message, or undefined once saved. */
  set(key: string, value: unknown, bridge?: BridgeContextValue): Promise<string | undefined>;
}

function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function createSettingsStore(registry: Registry): SettingsStore {
  const fields = settingFields(registry);
  const local = new Map<string, unknown>();
  const listeners = new Map<string, Set<() => void>>();
  const notify = (key: string) =>
    listeners.get(key)?.forEach((listener) => {
      listener();
    });

  const lookup = (key: string): RegisteredField => {
    const found = fields.get(key);
    if (!found) throw new Error(`No settings contribution has the key "${key}".`);
    return found;
  };
  const readLocal = (key: string): unknown => {
    if (local.has(key)) return local.get(key);
    let value: unknown;
    try {
      const text = storage()?.getItem(LOCAL_PREFIX + key);
      if (text !== null && text !== undefined) value = JSON.parse(text);
    } catch {
      // Unreadable: the default applies.
    }
    local.set(key, value);
    return value;
  };

  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the DOM types claim this global, but it is missing outside a browser (Node, tests)
  globalThis.addEventListener?.("storage", (event: StorageEvent) => {
    if (!event.key?.startsWith(LOCAL_PREFIX)) return;
    const key = event.key.slice(LOCAL_PREFIX.length);
    local.delete(key);
    notify(key);
  });

  return {
    fields,
    get(key, bridge) {
      const { field, section } = lookup(key);
      const where = section.storage ?? "local";
      const value =
        where === "local" ? readLocal(key) : bridge?.bridge.mirror.get<Record<string, unknown>>(where.statePath)?.[key];
      return value === undefined ? field.default : value;
    },
    subscribe(key, listener, bridge) {
      const { section } = lookup(key);
      const where = section.storage ?? "local";
      const set = listeners.get(key) ?? new Set();
      listeners.set(key, set);
      set.add(listener);
      const stopHost = where === "local" ? undefined : bridge?.api.state(where.statePath as never, listener);
      return () => {
        set.delete(listener);
        stopHost?.();
      };
    },
    async set(key, value, bridge) {
      const { field, section } = lookup(key);
      const error = validateSetting(field, value);
      if (error) return error;
      const where = section.storage ?? "local";
      if (where === "local") {
        local.set(key, value);
        try {
          storage()?.setItem(LOCAL_PREFIX + key, JSON.stringify(value));
        } catch {
          // Storage full or unavailable: the value still holds for this session.
        }
        notify(key);
        return undefined;
      }
      if (!bridge) return "The backend is not available, so this setting cannot be saved.";
      try {
        await bridge.api.call(where.method as never, { key, value });
        return undefined;
      } catch (failure) {
        return failure instanceof Error ? failure.message : String(failure);
      }
    },
  };
}

const stores = new WeakMap<Registry, SettingsStore>();

/** The app's settings store, made once per registry. */
export function settingsStore(registry: Registry): SettingsStore {
  let store = stores.get(registry);
  if (!store) {
    store = createSettingsStore(registry);
    stores.set(registry, store);
  }
  return store;
}
