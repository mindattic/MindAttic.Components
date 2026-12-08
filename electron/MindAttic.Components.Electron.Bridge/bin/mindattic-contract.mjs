#!/usr/bin/env node
// mindattic-contract <contract.ts> [--out <dir>] [--namespace <ns>]
// Loads the contract with esbuild and writes <App>.Contract.g.cs and contract.schema.json (default: beside it).
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { generateCSharp } from '../dist/contract/codegen/csharp.js';
import { formatJsonSchema } from '../dist/contract/codegen/jsonSchema.js';

function usage(message) {
  if (message) console.error(message);
  console.error('Usage: mindattic-contract <contract.ts> [--out <dir>] [--namespace <ns>]');
  process.exit(2);
}

const args = process.argv.slice(2);
let input;
let outDir;
let namespace;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--out') outDir = args[++i] ?? usage('--out needs a directory.');
  else if (arg === '--namespace') namespace = args[++i] ?? usage('--namespace needs a value.');
  else if (arg.startsWith('-')) usage(`Unknown option ${arg}.`);
  else if (input === undefined) input = arg;
  else usage(`Unexpected argument ${arg}.`);
}
if (!input) usage();

const entry = resolve(input);
const bundled = await build({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'error',
});
const temp = await mkdtemp(join(tmpdir(), 'mindattic-contract-'));
let contract;
try {
  const file = join(temp, 'contract.mjs');
  await writeFile(file, bundled.outputFiles[0].text);
  const module = await import(pathToFileURL(file).href);
  contract = module.default ?? module.contract;
} finally {
  await rm(temp, { recursive: true, force: true });
}
if (!contract || typeof contract.name !== 'string' || typeof contract.methods !== 'object') {
  usage(`${input} must export a defineContract(...) result as its default export (or as "contract").`);
}

const target = resolve(outDir ?? dirname(entry));
const csharpFile = join(target, `${contract.name}.Contract.g.cs`);
const schemaFile = join(target, 'contract.schema.json');
await writeFile(csharpFile, generateCSharp(contract, { namespace, source: basename(entry) }));
await writeFile(schemaFile, formatJsonSchema(contract));
console.log(`Wrote ${csharpFile}`);
console.log(`Wrote ${schemaFile}`);
