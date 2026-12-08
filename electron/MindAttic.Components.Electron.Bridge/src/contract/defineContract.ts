import type { Infer, ObjectSchema, Schema, Shape } from './schema.js';

export interface MethodSpec {
  readonly params: ObjectSchema<Shape>;
  readonly result: Schema;
  /** This method's call timeout; the client default (30 s) when left out. */
  readonly timeoutMs?: number;
  readonly description?: string;
}

/** One app's contract: its methods, state paths and events (PROTOCOL.md sections 4, 5 and 7). */
export interface ContractSpec {
  /** The app, e.g. `Gallery`; names the generated `Gallery.Contract.g.cs`. */
  readonly name: string;
  /** The generated C# namespace; default `<name>.Contract`. */
  readonly namespace?: string;
  /** By wire name, e.g. `gallery.items.rename`. */
  readonly methods: { readonly [method: string]: MethodSpec };
  /** By state path, e.g. `gallery.items`. */
  readonly state?: { readonly [path: string]: Schema };
  /** By event name without the `event.` prefix, e.g. `toast`. */
  readonly events?: { readonly [name: string]: ObjectSchema<Shape> };
}

export type MethodName<C extends ContractSpec> = keyof C['methods'] & string;
export type ParamsOf<C extends ContractSpec, M extends MethodName<C>> = Infer<C['methods'][M]['params']>;
export type ResultOf<C extends ContractSpec, M extends MethodName<C>> = Infer<C['methods'][M]['result']>;
export type StatePath<C extends ContractSpec> = keyof NonNullable<C['state']> & string;
export type StateOf<C extends ContractSpec, P extends StatePath<C>> = Infer<NonNullable<C['state']>[P]>;
export type EventName<C extends ContractSpec> = keyof NonNullable<C['events']> & string;
export type EventOf<C extends ContractSpec, E extends EventName<C>> = Infer<NonNullable<C['events']>[E]>;

const METHOD_NAME = /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/;
const STATE_PATH = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const EVENT_NAME = /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)*$/;
const RESERVED = ['session.', 'state.', 'host.', 'event.', '$/'];

/** Checks the names and returns the contract unchanged, typed exactly as written. */
export function defineContract<const C extends ContractSpec>(contract: C): C {
  if (!/^[A-Z][A-Za-z0-9]*$/.test(contract.name)) throw new Error(`Contract name ${contract.name} must be PascalCase.`);
  for (const method of Object.keys(contract.methods)) {
    if (!METHOD_NAME.test(method)) throw new Error(`Method ${method} must be dotted lower camelCase (area.noun.verb).`);
    if (RESERVED.some((prefix) => method.startsWith(prefix))) throw new Error(`Method ${method} uses a prefix reserved for the protocol.`);
  }
  for (const path of Object.keys(contract.state ?? {})) {
    if (!STATE_PATH.test(path)) throw new Error(`State path ${path} must be segments of [A-Za-z0-9_-] joined by dots.`);
  }
  for (const name of Object.keys(contract.events ?? {})) {
    if (!EVENT_NAME.test(name)) throw new Error(`Event ${name} must be lower camelCase, without the event. prefix.`);
  }
  return contract;
}
