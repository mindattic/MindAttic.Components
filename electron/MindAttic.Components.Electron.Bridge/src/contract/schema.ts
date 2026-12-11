/** A JSON Schema (draft 2020-12) document, as plain data. */
export type JsonSchema = Readonly<Record<string, unknown>>;

export type SchemaKind = 'string' | 'number' | 'integer' | 'boolean' | 'literal' | 'enum' | 'array' | 'object' | 'optional' | 'nullable' | 'record';

/** Every schema node. `~type` is compile-time only: it carries the TypeScript type and is never set. */
export interface Schema<T = unknown, K extends SchemaKind = SchemaKind> {
  readonly kind: K;
  readonly description?: string;
  /** The C# type name an object or enum schema is declared under, wherever it is used. */
  readonly name?: string;
  readonly '~type': T;
  toJsonSchema(): JsonSchema;
  /** A copy with a description, emitted into JSON Schema and as a C# doc comment. */
  describe(description: string): this;
  /** A copy declared in C# as `name` (an object or enum), instead of being named after the first place it is met. */
  named(name: string): this;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

export type Literal = string | number | boolean;
export type Shape = Readonly<Record<string, Schema>>;

export interface LiteralSchema<V extends Literal> extends Schema<V, 'literal'> {
  readonly value: V;
}
export interface EnumSchema<V extends string> extends Schema<V, 'enum'> {
  readonly values: readonly V[];
}
export interface ArraySchema<S extends Schema> extends Schema<Infer<S>[], 'array'> {
  readonly items: S;
}
export interface ObjectSchema<S extends Shape> extends Schema<ObjectOf<S>, 'object'> {
  readonly shape: S;
}
export interface OptionalSchema<S extends Schema> extends Schema<Infer<S> | undefined, 'optional'> {
  readonly inner: S;
}
export interface NullableSchema<S extends Schema> extends Schema<Infer<S> | null, 'nullable'> {
  readonly inner: S;
}
export interface RecordSchema<S extends Schema> extends Schema<Record<string, Infer<S>>, 'record'> {
  readonly values: S;
}

type OptionalKeys<S extends Shape> = { [K in keyof S]: S[K] extends { readonly kind: 'optional' } ? K : never }[keyof S];
type Simplify<T> = { [K in keyof T]: T[K] } & {};
export type ObjectOf<S extends Shape> = Simplify<
  { -readonly [K in Exclude<keyof S, OptionalKeys<S>>]: Infer<S[K]> } & { -readonly [K in OptionalKeys<S>]?: Infer<S[K]> }
>;

/** The structural view of a node, for code that walks schemas (the generators). */
export type SchemaNode =
  | (Schema & { readonly kind: 'string' | 'number' | 'integer' | 'boolean' })
  | (Schema & { readonly kind: 'literal'; readonly value: Literal })
  | (Schema & { readonly kind: 'enum'; readonly values: readonly string[] })
  | (Schema & { readonly kind: 'array'; readonly items: Schema })
  | (Schema & { readonly kind: 'object'; readonly shape: Shape })
  | (Schema & { readonly kind: 'optional' | 'nullable'; readonly inner: Schema })
  | (Schema & { readonly kind: 'record'; readonly values: Schema });

export function asNode(schema: Schema): SchemaNode {
  return schema as SchemaNode;
}

/** The JSON Schema of one node. */
export function toJsonSchema(schema: Schema): JsonSchema {
  const node = asNode(schema);
  const base = jsonSchemaOf(node);
  return node.description === undefined ? base : { ...base, description: node.description };
}

function jsonSchemaOf(node: SchemaNode): JsonSchema {
  switch (node.kind) {
    case 'string':
    case 'number':
    case 'integer':
    case 'boolean':
      return { type: node.kind };
    case 'literal':
      return { const: node.value };
    case 'enum':
      return { type: 'string', enum: [...node.values] };
    case 'array':
      return { type: 'array', items: toJsonSchema(node.items) };
    case 'object': {
      const entries = Object.entries(node.shape);
      const required = entries.filter(([, child]) => asNode(child).kind !== 'optional').map(([key]) => key);
      return {
        type: 'object',
        properties: Object.fromEntries(entries.map(([key, child]) => [key, toJsonSchema(child)])),
        required,
        additionalProperties: false,
      };
    }
    case 'optional':
      return toJsonSchema(node.inner);
    case 'nullable':
      return { anyOf: [toJsonSchema(node.inner), { type: 'null' }] };
    case 'record':
      return { type: 'object', additionalProperties: toJsonSchema(node.values) };
  }
}

function make<S extends Schema>(fields: Omit<S, '~type' | 'toJsonSchema' | 'describe' | 'named'>): S {
  const node = {
    ...fields,
    toJsonSchema(this: Schema) {
      return toJsonSchema(this);
    },
    describe(this: Schema, description: string) {
      return { ...this, description };
    },
    named(this: Schema, name: string) {
      return { ...this, name };
    },
  };
  return Object.freeze(node) as unknown as S;
}

/** The schema builder: each node knows its TypeScript type (`Infer<typeof node>`) and emits JSON Schema. */
export const t = {
  string: () => make<Schema<string, 'string'>>({ kind: 'string' }),
  number: () => make<Schema<number, 'number'>>({ kind: 'number' }),
  integer: () => make<Schema<number, 'integer'>>({ kind: 'integer' }),
  boolean: () => make<Schema<boolean, 'boolean'>>({ kind: 'boolean' }),
  literal: <const V extends Literal>(value: V) => make<LiteralSchema<V>>({ kind: 'literal', value }),
  enum: <const V extends string>(values: readonly [V, ...V[]]) => make<EnumSchema<V>>({ kind: 'enum', values }),
  array: <S extends Schema>(items: S) => make<ArraySchema<S>>({ kind: 'array', items }),
  object: <S extends Shape>(shape: S) => make<ObjectSchema<S>>({ kind: 'object', shape }),
  optional: <S extends Schema>(inner: S) => make<OptionalSchema<S>>({ kind: 'optional', inner }),
  nullable: <S extends Schema>(inner: S) => make<NullableSchema<S>>({ kind: 'nullable', inner }),
  record: <S extends Schema>(values: S) => make<RecordSchema<S>>({ kind: 'record', values }),
};
