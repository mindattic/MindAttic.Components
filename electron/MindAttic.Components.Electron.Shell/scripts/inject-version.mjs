// Writes package.json's version into dist/about/diagnostics.js in place of the kit-version placeholder, so the About
// page and Copy diagnostics name the kit that was built.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
const file = join(pkg, "dist", "about", "diagnostics.js");
const text = readFileSync(file, "utf8");
if (!text.includes("__MINDATTIC_KIT_VERSION__")) throw new Error(`${file} has no kit-version placeholder.`);
writeFileSync(file, text.replaceAll("__MINDATTIC_KIT_VERSION__", version));
