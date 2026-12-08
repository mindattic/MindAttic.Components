// Builds every workspace in dependency order: a package builds after the @mindattic/* packages it depends on, and the
// private app workspaces (the Gallery) build last, so a clean checkout with no dist/ builds in one command.
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const prefix = "MindAttic.Components.Electron.";

const workspaces = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name.startsWith(prefix))
  .map((entry) => join(root, entry.name, "package.json"))
  .filter((path) => existsSync(path))
  .map((path) => JSON.parse(readFileSync(path, "utf8")))
  .sort((a, b) => Number(Boolean(a.private)) - Number(Boolean(b.private)) || a.name.localeCompare(b.name));

const byName = new Map(workspaces.map((pkg) => [pkg.name, pkg]));
const order = [];
const state = new Map();

function visit(pkg) {
  if (state.get(pkg.name) === "done") return;
  if (state.get(pkg.name) === "visiting") throw new Error(`Workspace dependency cycle through ${pkg.name}.`);
  state.set(pkg.name, "visiting");
  const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
  for (const name of Object.keys(deps).sort()) {
    const dep = byName.get(name);
    if (dep) visit(dep);
  }
  state.set(pkg.name, "done");
  order.push(pkg);
}

for (const pkg of workspaces) visit(pkg);

for (const pkg of order) {
  if (!pkg.scripts?.build) continue;
  console.log(`\n> build ${pkg.name}`);
  execSync(`npm run build --workspace ${pkg.name}`, { cwd: root, stdio: "inherit" });
}
