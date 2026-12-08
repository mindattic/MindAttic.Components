#!/usr/bin/env node
// mindattic-contract <contract.ts> [--out <dir>] [--records-out <dir>] [--methods-out <dir>] [--namespace <ns>]
// Loads the contract with esbuild and writes <App>.Contract.g.cs (records, enums and name constants; needs only
// System.Text.Json) and contract.schema.json to --records-out, and <App>.Methods.g.cs (I<App>Methods with
// [HostMethod]) to --methods-out. Both default to --out, which defaults to the contract's folder; missing folders are made.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { generateCSharp, generateCSharpMethods } from '../dist/contract/codegen/csharp.js';
import { formatJsonSchema } from '../dist/contract/codegen/jsonSchema.js';

function usage(message) {
  if (message) console.error(message);
  console.error('Usage: mindattic-contract <contract.ts> [--out <dir>] [--records-out <dir>] [--methods-out <dir>] [--namespace <ns>]');
  process.exit(2);
}

const args = process.argv.slice(2);
let input;
let outDir;
let recordsDir;
let methodsDir;
let namespace;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--out') outDir = args[++i] ?? usage('--out needs a directory.');
  else if (arg === '--records-out') recordsDir = args[++i] ?? usage('--records-out needs a directory.');
  else if (arg === '--methods-out') methodsDir = args[++i] ?? usage('--methods-out needs a directory.');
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
const recordsTarget = recordsDir === undefined ? target : resolve(recordsDir);
const methodsTarget = methodsDir === undefined ? target : resolve(methodsDir);
const options = { namespace, source: basename(entry) };
const outputs = [
  [join(recordsTarget, `${contract.name}.Contract.g.cs`), generateCSharp(contract, options)],
  [join(recordsTarget, 'contract.schema.json'), formatJsonSchema(contract)],
  [join(methodsTarget, `${contract.name}.Methods.g.cs`), generateCSharpMethods(contract, options)],
];
for (const [file, text] of outputs) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
  console.log(`Wrote ${file}`);
}
