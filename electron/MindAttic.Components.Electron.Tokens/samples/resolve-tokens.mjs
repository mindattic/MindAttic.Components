// Joined run of the design tokens (M.COMP-T320): reads dist/all.css, applies every theme with applyTheme
// to a stand-in root element and resolves every --ma-* token through the cascade and var() references,
// with no browser. Run after `npm run build`: node samples/resolve-tokens.mjs
// Exits 1 when any token fails to resolve in any theme.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { applyTheme, currentTheme, themes, tokenProperties } from "@mindattic/electron-tokens";

const cssPath = fileURLToPath(import.meta.resolve("@mindattic/electron-tokens/all.css"));
const css = readFileSync(cssPath, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Splits a stylesheet into rules: { selectors, media, declarations, order }. */
function parseRules(text, media = [], rules = []) {
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    if (open < 0) break;
    const prelude = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (depth > 0 && j < text.length) {
      if (text[j] === "{") depth++;
      else if (text[j] === "}") depth--;
      j++;
    }
    const body = text.slice(open + 1, j - 1);
    if (prelude.startsWith("@media")) {
      parseRules(body, [...media, prelude.slice("@media".length).trim()], rules);
    } else if (!prelude.startsWith("@")) {
      const declarations = [];
      for (const part of body.split(";")) {
        const colon = part.indexOf(":");
        if (colon < 0) continue;
        declarations.push([part.slice(0, colon).trim(), part.slice(colon + 1).trim()]);
      }
      rules.push({ selectors: prelude.split(",").map((s) => s.trim()), media, declarations, order: rules.length });
    }
    i = j;
  }
  return rules;
}

/** The specificity a selector has against the root element, or -1 when it does not match it. */
function matchRoot(selector, theme) {
  let rest = selector;
  let specificity = 0;
  if (rest.startsWith(":root")) {
    rest = rest.slice(":root".length);
    specificity++;
  }
  for (const m of rest.matchAll(/\[data-theme(?:="([^"]*)")?\]/g)) {
    if (m[1] !== undefined && m[1] !== theme) return -1;
    specificity++;
  }
  rest = rest.replace(/\[data-theme(?:="[^"]*")?\]/g, "");
  return rest === "" && specificity > 0 ? specificity : -1;
}

/** The custom properties the root element has for `theme` under the active media `conditions`. */
function cascade(rules, theme, conditions) {
  const winners = new Map();
  for (const rule of rules) {
    if (!rule.media.every((m) => conditions.has(m))) continue;
    const specificity = Math.max(...rule.selectors.map((s) => matchRoot(s, theme)));
    if (specificity < 0) continue;
    for (const [name, value] of rule.declarations) {
      if (!name.startsWith("--")) continue;
      const prior = winners.get(name);
      if (!prior || specificity >= prior.specificity) winners.set(name, { value, specificity });
    }
  }
  return new Map([...winners].map(([name, { value }]) => [name, value]));
}

/** Substitutes var() references; returns undefined when a reference is missing or cyclic. */
function resolve(name, props, seen = new Set()) {
  if (seen.has(name) || !props.has(name)) return undefined;
  seen.add(name);
  let value = props.get(name);
  const ref = /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/;
  for (let m = value.match(ref); m; m = value.match(ref)) {
    const inner = resolve(m[1], props, new Set(seen)) ?? m[2]?.trim();
    if (inner === undefined || inner === "") return undefined;
    value = value.replace(m[0], inner);
  }
  return value;
}

const rules = parseRules(css);
const declared = new Set(rules.flatMap((r) => r.declarations.map(([n]) => n)).filter((n) => n.startsWith("--ma-")));
const typed = Object.values(tokenProperties);
const missingTyped = typed.filter((p) => !declared.has(p));
const mediaConditions = [...new Set(rules.flatMap((r) => r.media))];
console.log(`all.css: ${cssPath}`);
console.log(`${rules.length} rules, ${declared.size} --ma-* tokens declared, ${typed.length} typed colour tokens, media: ${mediaConditions.join(" | ")}`);
if (missingTyped.length) console.log(`typed tokens missing from all.css: ${missingTyped.join(", ")}`);

const root = { dataset: {} };
const passes = [{ label: "", conditions: new Set() }, ...mediaConditions.map((m) => ({ label: ` @media ${m}`, conditions: new Set([m]) }))];
let failures = missingTyped.length;
for (const pass of passes) {
  for (const { name } of themes) {
    applyTheme(name, root);
    const props = cascade(rules, currentTheme(root), pass.conditions);
    const unresolved = [...declared].filter((token) => resolve(token, props) === undefined);
    failures += unresolved.length;
    const sample = ["--ma-surface", "--ma-accent", "--ma-focus-ring"].map((t) => `${t}=${resolve(t, props)}`).join(" ");
    console.log(
      `${unresolved.length ? "FAIL" : "ok  "} ${name.padEnd(13)}${pass.label}: ${declared.size - unresolved.length}/${declared.size} resolve; ${sample}` +
        (unresolved.length ? `; unresolved ${unresolved.join(", ")}` : ""),
    );
  }
}
console.log(failures ? `${failures} unresolved token(s)` : `every --ma-* token resolves in all ${themes.length} themes`);
process.exitCode = failures ? 1 : 0;
