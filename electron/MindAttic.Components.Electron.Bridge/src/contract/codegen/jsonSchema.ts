import type { ContractSpec } from '../defineContract.js';
import { toJsonSchema, type JsonSchema } from '../schema.js';

/**
 * `contract.schema.json`: the contract as JSON Schema (draft 2020-12) per method's params and result, per state path
 * and per event, in the contract's own order, so the same contract always gives the same file.
 */
export function generateJsonSchema(contract: ContractSpec): JsonSchema {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `urn:mindattic:contract:${contract.name}`,
    title: `${contract.name} contract`,
    methods: Object.fromEntries(
      Object.entries(contract.methods).map(([name, spec]) => [
        name,
        {
          ...(spec.description === undefined ? {} : { description: spec.description }),
          ...(spec.timeoutMs === undefined ? {} : { timeoutMs: spec.timeoutMs }),
          params: toJsonSchema(spec.params),
          result: toJsonSchema(spec.result),
        },
      ]),
    ),
    state: Object.fromEntries(Object.entries(contract.state ?? {}).map(([path, schema]) => [path, toJsonSchema(schema)])),
    events: Object.fromEntries(Object.entries(contract.events ?? {}).map(([name, schema]) => [name, toJsonSchema(schema)])),
  };
}

/** The file text: two-space JSON and a final newline. */
export function formatJsonSchema(contract: ContractSpec): string {
  return `${JSON.stringify(generateJsonSchema(contract), null, 2)}\n`;
}
