import { deepEqual } from '../client/jsonPatch.js';
import type { JsonPatchOp } from '../protocol/messages.js';

/**
 * The RFC 6902 operations that turn `before` into `after` (both plain JSON). Objects diff by key, arrays by index
 * with trailing adds and removes, anything else is one `replace`. Applying the result with `applyPatch` gives a value
 * deep-equal to `after`.
 */
export function diff(before: unknown, after: unknown, pointer = ''): JsonPatchOp[] {
  if (deepEqual(before, after)) return [];
  if (Array.isArray(before) && Array.isArray(after)) {
    const ops: JsonPatchOp[] = [];
    const common = Math.min(before.length, after.length);
    for (let i = 0; i < common; i++) ops.push(...diff(before[i], after[i], `${pointer}/${String(i)}`));
    for (let i = before.length - 1; i >= after.length; i--) ops.push({ op: 'remove', path: `${pointer}/${String(i)}` });
    for (let i = before.length; i < after.length; i++) ops.push({ op: 'add', path: `${pointer}/${String(i)}`, value: after[i] });
    return ops;
  }
  if (isPlainObject(before) && isPlainObject(after)) {
    const ops: JsonPatchOp[] = [];
    for (const key of Object.keys(before)) {
      if (!Object.hasOwn(after, key)) ops.push({ op: 'remove', path: `${pointer}/${escapeToken(key)}` });
    }
    for (const [key, value] of Object.entries(after)) {
      const child = `${pointer}/${escapeToken(key)}`;
      if (Object.hasOwn(before, key)) ops.push(...diff(before[key], value, child));
      else ops.push({ op: 'add', path: child, value });
    }
    return ops;
  }
  return [{ op: 'replace', path: pointer, value: after }];
}

function escapeToken(key: string): string {
  return key.replaceAll('~', '~0').replaceAll('/', '~1');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
