import hljs from "highlight.js/lib/core";
import type { LanguageFn } from "highlight.js";

/** A highlighted run: plain text, or a span carrying highlight.js scope classes (mapped to tokens in CodeBlock.css). */
export type HighlightNode = string | { readonly className: string; readonly children: HighlightNode[] };

type Loader = () => Promise<{ default: LanguageFn }>;

/** The languages a fence can name, each its own chunk, fetched the first time a block uses it. */
const LOADERS: Record<string, Loader> = {
  bash: () => import("highlight.js/lib/languages/bash"),
  c: () => import("highlight.js/lib/languages/c"),
  cpp: () => import("highlight.js/lib/languages/cpp"),
  csharp: () => import("highlight.js/lib/languages/csharp"),
  css: () => import("highlight.js/lib/languages/css"),
  diff: () => import("highlight.js/lib/languages/diff"),
  dockerfile: () => import("highlight.js/lib/languages/dockerfile"),
  go: () => import("highlight.js/lib/languages/go"),
  ini: () => import("highlight.js/lib/languages/ini"),
  java: () => import("highlight.js/lib/languages/java"),
  javascript: () => import("highlight.js/lib/languages/javascript"),
  json: () => import("highlight.js/lib/languages/json"),
  kotlin: () => import("highlight.js/lib/languages/kotlin"),
  lua: () => import("highlight.js/lib/languages/lua"),
  markdown: () => import("highlight.js/lib/languages/markdown"),
  php: () => import("highlight.js/lib/languages/php"),
  plaintext: () => import("highlight.js/lib/languages/plaintext"),
  powershell: () => import("highlight.js/lib/languages/powershell"),
  python: () => import("highlight.js/lib/languages/python"),
  ruby: () => import("highlight.js/lib/languages/ruby"),
  rust: () => import("highlight.js/lib/languages/rust"),
  scss: () => import("highlight.js/lib/languages/scss"),
  shell: () => import("highlight.js/lib/languages/shell"),
  sql: () => import("highlight.js/lib/languages/sql"),
  swift: () => import("highlight.js/lib/languages/swift"),
  typescript: () => import("highlight.js/lib/languages/typescript"),
  xml: () => import("highlight.js/lib/languages/xml"),
  yaml: () => import("highlight.js/lib/languages/yaml"),
};

const ALIASES: Record<string, string> = {
  sh: "bash",
  zsh: "bash",
  console: "shell",
  "c++": "cpp",
  h: "c",
  hpp: "cpp",
  cs: "csharp",
  "c#": "csharp",
  docker: "dockerfile",
  golang: "go",
  toml: "ini",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsonc: "json",
  kt: "kotlin",
  md: "markdown",
  text: "plaintext",
  txt: "plaintext",
  ps: "powershell",
  ps1: "powershell",
  pwsh: "powershell",
  py: "python",
  rb: "ruby",
  rs: "rust",
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  html: "xml",
  svg: "xml",
  xaml: "xml",
  csproj: "xml",
  yml: "yaml",
};

const loading = new Map<string, Promise<boolean>>();

/** The registered name for a fence's language, or undefined when highlighting does not know it. */
export function languageName(lang: string): string | undefined {
  const name = lang.toLowerCase();
  const resolved = ALIASES[name] ?? name;
  return resolved in LOADERS ? resolved : undefined;
}

/** True once `name` is registered and highlight() can use it. */
export function isLanguageLoaded(name: string): boolean {
  return hljs.getLanguage(name) !== undefined;
}

/** Fetches and registers a language once; resolves whether it is usable. */
export function loadLanguage(name: string): Promise<boolean> {
  let pending = loading.get(name);
  if (!pending) {
    const loader = LOADERS[name];
    pending = loader
      ? loader().then(
          (module) => {
            hljs.registerLanguage(name, module.default);
            return true;
          },
          () => false,
        )
      : Promise.resolve(false);
    loading.set(name, pending);
  }
  return pending;
}

/**
 * Highlights `code` in a loaded language as text and scope spans. highlight.js escapes the code and emits only
 * spans; the markup is read back through an inert DOMParser document and only text and span class names are kept.
 */
export function highlight(code: string, name: string): HighlightNode[] {
  const html = hljs.highlight(code, { language: name, ignoreIllegals: true }).value;
  const body = new DOMParser().parseFromString(`<pre>${html}</pre>`, "text/html").body.firstChild;
  return body ? toNodes(body.childNodes) : [code];
}

function toNodes(list: NodeListOf<ChildNode>): HighlightNode[] {
  const out: HighlightNode[] = [];
  for (const node of list) {
    if (node.nodeType === Node.TEXT_NODE) out.push(node.textContent ?? "");
    else if (node instanceof HTMLSpanElement) out.push({ className: node.className, children: toNodes(node.childNodes) });
    else out.push(node.textContent ?? "");
  }
  return out;
}
