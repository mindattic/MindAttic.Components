#!/usr/bin/env node
// npm create @mindattic/electron-app <App> [options]: writes a new Electron app on the MindAttic kit (README.md).
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const templates = join(here, 'templates');

/** The kit packages an app depends on, by their folder in the kit's electron/ folder. */
const kitPackages = {
  '@mindattic/electron-bridge': 'MindAttic.Components.Electron.Bridge',
  '@mindattic/electron-build': 'MindAttic.Components.Electron.Build',
  '@mindattic/electron-main': 'MindAttic.Components.Electron.Main',
  '@mindattic/electron-react': 'MindAttic.Components.Electron.React',
  '@mindattic/electron-shell': 'MindAttic.Components.Electron.Shell',
  '@mindattic/electron-tokens': 'MindAttic.Components.Electron.Tokens',
};

/** The third-party packages an app builds with, at the versions the kit builds with. */
const toolPackages = {
  '@types/node': '24.19.4',
  '@types/react': '19.3.3',
  '@types/react-dom': '19.3.0',
  electron: '45.4.1',
  react: '19.3.1',
  'react-dom': '19.3.1',
  typescript: '7.0.2',
};

const usageText = `Usage: create-electron-app <App> [options]

  <App>                   The app's name, e.g. MindAttic.Orchestrator: the exe is <App>.Electron.exe and the
                          backend <App>.UiHost.exe.
  --dir <folder>          Where to write the app. Default: ./<App>.
  --name <name>           The short name: the host of the app://<name>/ renderer URL (lower case, digits, dashes).
                          Default: the last part of <App>, in lower case.
  --product-name <text>   The name people see (window title, Start menu). Default: <App>.
  --app-id <id>           The Windows app id. Default: com.mindattic.<App in lower case>.
  --exe-name <name>       The executable, without .exe. Default: <App>.Electron.
  --scheme <scheme>       The deep-link scheme (<scheme>://path opens the app). Default: the short name.
  --no-scheme             No deep-link scheme.
  --dotnet                Add a .NET backend: <App>.UiHost (AddElectronHost, AddContract with the C# generated from
                          contract.ts on each build), in --ui-host-dir.
  --ui-host-dir <folder>  Where --dotnet writes <App>.UiHost. Default: <App>.UiHost beside --dir.
  --ui-host <folder>      Use an existing UiHost project instead: Main starts its exe, and npm run contract writes
                          the contract's C# into its Contract folder.
                          Without --dotnet or --ui-host, main hosts the contract in-process (Node).
  --kit <folder>          A kit checkout's electron/ folder: its packages are packed into <dir>/kit and the app
                          depends on those. Default: the checkout this scaffolder runs from, when it is one.
  --kit-version <range>   Depend on the published kit packages at this version instead. Default: ^1.0.0.
  --force                 Write into a folder that is not empty.
  -h, --help              Show this help.`;

function fail(message) {
  console.error(message);
  console.error('');
  console.error(usageText);
  process.exit(2);
}

const { values: flags, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        dir: { type: 'string' },
        name: { type: 'string' },
        'product-name': { type: 'string' },
        'app-id': { type: 'string' },
        'exe-name': { type: 'string' },
        scheme: { type: 'string' },
        'no-scheme': { type: 'boolean' },
        dotnet: { type: 'boolean' },
        'ui-host-dir': { type: 'string' },
        'ui-host': { type: 'string' },
        kit: { type: 'string' },
        'kit-version': { type: 'string' },
        force: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    return fail(error.message);
  }
})();

if (flags.help) {
  console.log(usageText);
  process.exit(0);
}
if (positionals.length !== 1) fail(positionals.length ? `Unexpected argument ${positionals[1]}.` : 'Name the app.');
const appName = positionals[0];
if (!/^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)*$/.test(appName)) {
  fail(`<App> "${appName}" must be dot-separated letters and digits, e.g. MindAttic.Orchestrator.`);
}
if (flags.scheme !== undefined && flags['no-scheme']) fail('--scheme and --no-scheme cannot both be given.');
if (flags.kit !== undefined && flags['kit-version'] !== undefined) fail('--kit and --kit-version cannot both be given.');
if (flags.dotnet && flags['ui-host'] !== undefined) fail('--dotnet and --ui-host cannot both be given.');
if (flags['ui-host-dir'] !== undefined && !flags.dotnet) fail('--ui-host-dir needs --dotnet.');

const shortName = flags.name ?? appName.split('.').at(-1).toLowerCase();
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(shortName)) fail(`--name "${shortName}" must be lower-case letters, digits and dashes.`);
const scheme = flags['no-scheme'] ? undefined : (flags.scheme ?? shortName);
if (scheme !== undefined && !/^[a-z][a-z0-9+.-]*$/.test(scheme)) fail(`--scheme "${scheme}" is not a URL scheme.`);
const productName = flags['product-name'] ?? appName;
const exeName = flags['exe-name'] ?? `${appName}.Electron`;
if (/[\\/:*?"<>|]/.test(exeName) || exeName.endsWith('.exe')) fail(`--exe-name "${exeName}" must be a file name without .exe.`);
const contractName = appName.split('.').map((part) => part[0].toUpperCase() + part.slice(1)).join('');
const target = resolve(flags.dir ?? appName);

/** Forward slashes, for paths written into TypeScript and package.json. */
const slashed = (path) => path.replaceAll('\\', '/');

/** The .NET backend: its project folder, exe name and target framework; undefined for none. */
function uiHost() {
  if (flags.dotnet) {
    const folder = resolve(flags['ui-host-dir'] ?? join(dirname(target), `${appName}.UiHost`));
    return { folder, exe: `${appName}.UiHost`, targetFramework: 'net10.0', generated: true };
  }
  if (flags['ui-host'] === undefined) return undefined;
  const folder = resolve(flags['ui-host']);
  const project = existsSync(folder) ? readdirSync(folder).find((name) => name.endsWith('.csproj')) : undefined;
  if (!project) fail(`--ui-host ${folder} holds no .csproj.`);
  const text = readFileSync(join(folder, project), 'utf8');
  const exe = /<AssemblyName>([^<]+)<\/AssemblyName>/.exec(text)?.[1] ?? project.slice(0, -'.csproj'.length);
  const targetFramework = /<TargetFramework>([^<]+)<\/TargetFramework>/.exec(text)?.[1];
  if (!targetFramework) fail(`${join(folder, project)} names no single <TargetFramework>.`);
  return { folder, exe, targetFramework, generated: false };
}
const backend = uiHost();

const values = {
  __APP__: appName,
  __NAME__: shortName,
  __TITLE__: productName,
  __PRODUCT__: productName,
  __APP_ID__: flags['app-id'] ?? `com.mindattic.${appName.toLowerCase()}`,
  __EXE__: exeName,
  __CONTRACT__: contractName,
  __PACKAGE__: exeName.toLowerCase().replace(/[^a-z0-9._-]+/g, '-'),
  __SCHEME__: scheme,
  __UIHOST_EXE__: backend && backend.exe !== `${appName}.UiHost` ? `${backend.exe}.exe` : undefined,
  __UIHOST_DEV_PATH__: backend
    ? slashed(relative(target, join(backend.folder, 'bin', 'Debug', backend.targetFramework, `${backend.exe}.exe`)))
    : undefined,
  __ELECTRON_DIR__: backend ? relative(backend.folder, target) : undefined,
};

/** Fills the placeholders; a line naming one with no value (no scheme, the default exe name) is dropped. */
function fill(text) {
  const unset = Object.keys(values).filter((key) => values[key] === undefined);
  const lines = text.split('\n').filter((line) => !unset.some((key) => line.includes(key)));
  return lines.join('\n').replace(/__[A-Z_]+__/g, (key) => values[key] ?? key);
}

function copyTemplate(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const destination = join(to, entry.name === '_gitignore' ? '.gitignore' : fill(entry.name));
    if (entry.isDirectory()) copyTemplate(source, destination);
    else if (entry.name.endsWith('.ico')) copyFileSync(source, destination);
    else writeFileSync(destination, fill(readFileSync(source, 'utf8')));
  }
}

function writeFilled(templateFile, to) {
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, fill(readFileSync(join(templates, templateFile), 'utf8')));
}

/** The kit's electron/ folder to pack from, or undefined to depend on published versions. */
function kitFolder() {
  if (flags['kit-version'] !== undefined) return undefined;
  const folder = resolve(flags.kit ?? join(here, '..'));
  const complete = Object.values(kitPackages).every((name) => existsSync(join(folder, name, 'package.json')));
  if (complete) return folder;
  if (flags.kit !== undefined) fail(`--kit ${folder} does not hold the kit's packages (${Object.values(kitPackages).join(', ')}).`);
  return undefined;
}

/** Runs npm's own CLI script with this Node (npm create sets npm_execpath), so no shell or npm.cmd is involved. */
function npm(args, cwd) {
  const cli = process.env.npm_execpath ?? join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (!existsSync(cli)) return execFileSync('npm', args, { cwd, encoding: 'utf8' });
  return execFileSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
}

/** Packs each kit package into <target>/kit and returns its file: dependency spec. */
function packKit(folder) {
  const destination = join(target, 'kit');
  mkdirSync(destination, { recursive: true });
  const specs = {};
  for (const [name, packageFolder] of Object.entries(kitPackages)) {
    const source = join(folder, packageFolder);
    if (!existsSync(join(source, 'dist'))) fail(`${source} is not built; run npm run build in ${folder} first.`);
    const output = npm(['pack', source, '--pack-destination', destination, '--json', '--silent'], destination);
    const [packed] = JSON.parse(output);
    specs[name] = `file:kit/${packed.filename}`;
  }
  return specs;
}

for (const folder of [target, ...(backend?.generated ? [backend.folder] : [])]) {
  if (existsSync(folder) && readdirSync(folder).length > 0 && !flags.force) {
    fail(`${folder} is not empty; pass --force to write into it.`);
  }
}

copyTemplate(join(templates, 'app'), target);
writeFilled(backend ? 'main/uihost.ts' : 'main/node.ts', join(target, 'src', 'main', 'index.ts'));
if (backend?.generated) copyTemplate(join(templates, 'uihost'), backend.folder);

const kit = kitFolder();
const kitSpecs = kit
  ? packKit(kit)
  : Object.fromEntries(Object.keys(kitPackages).map((name) => [name, flags['kit-version'] ?? '^1.0.0']));
const packageFile = join(target, 'package.json');
const pkg = JSON.parse(readFileSync(packageFile, 'utf8'));
pkg.devDependencies = Object.fromEntries(Object.entries({ ...kitSpecs, ...toolPackages }).sort(([a], [b]) => a.localeCompare(b)));
if (backend) pkg.scripts.contract = `mindattic-contract contract.ts --out ${slashed(relative(target, join(backend.folder, 'Contract')))}`;
writeFileSync(packageFile, `${JSON.stringify(pkg, null, 2)}\n`);

const shown = relative(process.cwd(), target) || '.';
console.log(`Created ${appName} in ${target}${kit ? ` (kit packed from ${kit})` : ''}.`);
console.log('');
console.log(`  cd ${shown}`);
console.log('  npm install');
console.log('  npm run build      (npm run dev to run it, npm run release for the Release folder)');
if (backend?.generated) {
  console.log(`  dotnet build ${slashed(relative(target, backend.folder))}   (generates its Contract/*.g.cs from contract.ts first)`);
} else if (backend) {
  console.log('');
  console.log(`Main starts ${backend.exe}. npm run contract writes ${contractName}.Contract.g.cs and ${contractName}.Methods.g.cs`);
  console.log(`into its Contract folder: implement I${contractName}Methods and register it with`);
  console.log(`builder.AddContract<I${contractName}Methods, YourMethods>() before app.MapElectronHost().`);
}
