/**
 * `@mindattic/electron-bridge/contract`: one `contract.ts` per app types both sides (samples/echo.contract.ts).
 * The renderer gets `createTypedClient(contract, { client, mirror, events })`; the `mindattic-contract` CLI turns the
 * same file into the .NET Host's C# records and method interface.
 */
export * from './contract/index.js';
