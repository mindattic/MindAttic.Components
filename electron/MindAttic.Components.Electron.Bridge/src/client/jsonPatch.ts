import type { JsonPatchOp } from '../protocol/messages.js';

/** An RFC 6902 operation that could not be applied (a failed `test`, a missing target, a bad pointer). */
export class JsonPatchError extends Error {
  override readonly name = 'JsonPatchError';
  constructor(
    message: string,
    readonly op: JsonPatchOp,
  ) {
    super(message);
  }
}

type Json = unknown;
type Container = Record<string, Json> | Json[];

/**
 * Applies RFC 6902 operations without mutating `document`: every object and array on a changed path is copied, and
 * everything else is shared, so a consumer can compare by reference. Throws JsonPatchError; nothing is half-applied.
 */
export function applyPatch<T>(document: T, ops: readonly JsonPatchOp[]): T {
  let doc: Json = document;
  for (const op of ops) doc = applyOp(doc, op);
  return doc as T;
}

function applyOp(doc: Json, op: JsonPatchOp): Json {
  const path = parsePointer(op.path, op);
  switch (op.op) {
    case 'add':
      return add(doc, path, op.value, op);
    case 'remove':
      return remove(doc, path, op);
    case 'replace':
      get(doc, path, op);
      return path.length === 0 ? op.value : update(doc, path.slice(0, -1), op, (parent) => setChild(parent, last(path), op.value, false, op));
    case 'move': {
      const from = parsePointer(op.from, op);
      if (from.length < path.length && from.every((token, i) => token === path[i])) {
        throw new JsonPatchError(`Cannot move ${op.from} into its own child ${op.path}.`, op);
      }
      const value = get(doc, from, op);
      return add(remove(doc, from, op), path, value, op);
    }
    case 'copy':
      return add(doc, path, get(doc, parsePointer(op.from, op), op), op);
    case 'test':
      if (!deepEqual(get(doc, path, op), op.value)) throw new JsonPatchError(`Test failed at ${op.path}.`, op);
      return doc;
  }
}

function add(doc: Json, path: string[], value: Json, op: JsonPatchOp): Json {
  if (path.length === 0) return value;
  return update(doc, path.slice(0, -1), op, (parent) => setChild(parent, last(path), value, true, op));
}

function remove(doc: Json, path: string[], op: JsonPatchOp): Json {
  if (path.length === 0) throw new JsonPatchError('Cannot remove the whole document.', op);
  return update(doc, path.slice(0, -1), op, (parent) => {
    const key = last(path);
    if (Array.isArray(parent)) {
      const index = arrayIndex(parent, key, false, op);
      return [...parent.slice(0, index), ...parent.slice(index + 1)];
    }
    if (!Object.hasOwn(parent, key)) throw new JsonPatchError(`Nothing to remove at ${op.path}.`, op);
    const { [key]: _removed, ...rest } = parent;
    return rest;
  });
}

function setChild(parent: Container, key: string, value: Json, insert: boolean, op: JsonPatchOp): Container {
  if (Array.isArray(parent)) {
    const index = arrayIndex(parent, key, insert, op);
    return insert ? [...parent.slice(0, index), value, ...parent.slice(index)] : parent.map((item, i) => (i === index ? value : item));
  }
  if (!insert && !Object.hasOwn(parent, key)) throw new JsonPatchError(`Nothing to replace at ${op.path}.`, op);
  return { ...parent, [key]: value };
}

/** Copies every container from the root down to `path` and hands the last one to `change`. */
function update(doc: Json, path: string[], op: JsonPatchOp, change: (parent: Container) => Container): Json {
  const node = doc;
  if (!isContainer(node)) throw new JsonPatchError(`No object or array at ${op.path}.`, op);
  if (path.length === 0) return change(node);
  const [head, ...rest] = path as [string, ...string[]];
  const child = getChild(node, head, op);
  return setChild(node, head, update(child, rest, op, change), false, op);
}

function get(doc: Json, path: string[], op: JsonPatchOp): Json {
  let node = doc;
  for (const token of path) {
    if (!isContainer(node)) throw new JsonPatchError(`No value at ${op.path}.`, op);
    node = getChild(node, token, op);
  }
  return node;
}

function getChild(node: Container, key: string, op: JsonPatchOp): Json {
  if (Array.isArray(node)) return node[arrayIndex(node, key, false, op)];
  if (!Object.hasOwn(node, key)) throw new JsonPatchError(`No value at ${op.path}.`, op);
  return node[key];
}

function arrayIndex(array: readonly Json[], key: string, insert: boolean, op: JsonPatchOp): number {
  if (insert && key === '-') return array.length;
  if (!/^(0|[1-9][0-9]*)$/.test(key)) throw new JsonPatchError(`Bad array index ${key} in ${op.path}.`, op);
  const index = Number(key);
  if (index > array.length || (!insert && index === array.length)) throw new JsonPatchError(`Index ${key} is out of range in ${op.path}.`, op);
  return index;
}

function parsePointer(pointer: string, op: JsonPatchOp): string[] {
  if (pointer === '') return [];
  if (!pointer.startsWith('/')) throw new JsonPatchError(`Bad JSON Pointer ${pointer}.`, op);
  return pointer
    .slice(1)
    .split('/')
    .map((token) => token.replaceAll('~1', '/').replaceAll('~0', '~'));
}

function last(path: string[]): string {
  return path[path.length - 1] ?? '';
}

function isContainer(value: Json): value is Container {
  return typeof value === 'object' && value !== null;
}

export function deepEqual(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (!isContainer(a) || !isContainer(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => deepEqual(item, b[i]));
  const aObj = a as Record<string, Json>;
  const bObj = b as Record<string, Json>;
  const keys = Object.keys(aObj);
  return keys.length === Object.keys(bObj).length && keys.every((key) => Object.hasOwn(bObj, key) && deepEqual(aObj[key], bObj[key]));
}
