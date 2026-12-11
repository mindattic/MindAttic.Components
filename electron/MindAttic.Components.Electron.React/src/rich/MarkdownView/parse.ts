import MarkdownIt, { type Token } from "markdown-it";

/**
 * The markdown tree MarkdownView renders. markdown-it parses GitHub-flavoured markdown (tables, strikethrough,
 * linkified URLs; task lists are read from list items here) with HTML off, so raw HTML stays literal text and no
 * node ever carries markup to inject.
 */
export type MdNode =
  | { readonly kind: "element"; readonly tag: MdTag; readonly attrs: MdAttrs; readonly children: MdNode[] }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "code"; readonly text: string }
  | { readonly kind: "fence"; readonly lang: string; readonly text: string }
  | { readonly kind: "image"; readonly src: string; readonly alt: string; readonly title?: string }
  | { readonly kind: "break" }
  | { readonly kind: "rule" };

export type MdTag =
  | "p"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "h5"
  | "h6"
  | "blockquote"
  | "ul"
  | "ol"
  | "li"
  | "table"
  | "thead"
  | "tbody"
  | "tr"
  | "th"
  | "td"
  | "em"
  | "strong"
  | "s"
  | "a"
  | "tight";

export interface MdAttrs {
  readonly href?: string;
  readonly title?: string;
  readonly start?: number;
  readonly align?: "left" | "center" | "right";
  /** A GitHub task-list item: true when ticked. */
  readonly task?: boolean;
}

const TAGS = new Set<string>(["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "em", "strong", "s", "a"]);

const SAFE_LINK = /^(?:https?:|mailto:)/i;
const SAFE_IMAGE = /^(?:https?:|data:image\/(?:png|gif|jpeg|webp);)/i;
const TASK = /^\[([ xX])\]\s/;

/** Schemes no app may allow: they run code or reach the local disk (M.COMP-T659). */
const NEVER_LINK = new Set(["javascript", "vbscript", "data", "file", "blob"]);
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/**
 * The link target when it is http(s) or mailto, or uses one of the app's own `schemes` (such as "orchestrator",
 * M.COMP-T659), else undefined: such links render as their text alone. javascript, vbscript, data, file and blob are
 * never allowed, whatever `schemes` says.
 */
export function safeHref(url: string | null | undefined, schemes: readonly string[] = []): string | undefined {
  const href = url?.trim();
  if (!href) return undefined;
  if (SAFE_LINK.test(href)) return href;
  const scheme = SCHEME.exec(href)?.[1]?.toLowerCase();
  return scheme && !NEVER_LINK.has(scheme) && schemes.some((s) => s.toLowerCase() === scheme) ? href : undefined;
}

let parser: MarkdownIt | undefined;

function markdownIt(): MarkdownIt {
  parser ??= new MarkdownIt("default", { html: false, linkify: true, typographer: false });
  return parser;
}

/**
 * Parses markdown into the tree; `env` carries link reference definitions across separately parsed blocks, and
 * `linkSchemes` are the app's own link schemes kept beside http(s) and mailto (see safeHref).
 */
export function parseMarkdown(source: string, env: object = {}, linkSchemes: readonly string[] = []): MdNode[] {
  return toTree(markdownIt().parse(source, env), linkSchemes);
}

/** The raw block tokens, for splitting a document into its top-level blocks. */
export function blockTokens(source: string, env: object = {}): Token[] {
  return markdownIt().parse(source, env);
}

function toTree(tokens: readonly Token[], linkSchemes: readonly string[]): MdNode[] {
  const root: MdNode[] = [];
  const stack: MdNode[][] = [root];
  const add = (node: MdNode) => stack[stack.length - 1]!.push(node);
  const walk = (list: readonly Token[]) => {
    for (const token of list) {
      if (token.nesting === 1) {
        const tag = token.hidden && token.tag === "p" ? "tight" : token.tag;
        const attrs = attributes(token, linkSchemes);
        if (!(TAGS.has(tag) || tag === "tight") || (tag === "a" && attrs.href === undefined)) {
          stack.push(stack[stack.length - 1]!);
          continue;
        }
        const children: MdNode[] = [];
        add({ kind: "element", tag: tag as MdTag, attrs, children });
        stack.push(children);
        continue;
      }
      if (token.nesting === -1) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      switch (token.type) {
        case "inline":
          walk(token.children ?? []);
          break;
        case "text":
          if (token.content) add({ kind: "text", text: token.content });
          break;
        case "softbreak":
          add({ kind: "text", text: "\n" });
          break;
        case "hardbreak":
          add({ kind: "break" });
          break;
        case "code_inline":
          add({ kind: "code", text: token.content });
          break;
        case "fence":
          add({ kind: "fence", lang: token.info.trim().split(/\s+/)[0] ?? "", text: token.content });
          break;
        case "code_block":
          add({ kind: "fence", lang: "", text: token.content });
          break;
        case "hr":
          add({ kind: "rule" });
          break;
        case "image": {
          const src = token.attrGet("src")?.trim() ?? "";
          const alt = token.content;
          if (SAFE_IMAGE.test(src)) add({ kind: "image", src, alt, ...(token.attrGet("title") ? { title: token.attrGet("title")! } : {}) });
          else if (alt) add({ kind: "text", text: alt });
          break;
        }
        default:
          if (token.content) add({ kind: "text", text: token.content });
      }
    }
  };
  walk(tokens);
  markTasks(root);
  return root;
}

function attributes(token: Token, linkSchemes: readonly string[]): MdAttrs {
  switch (token.tag) {
    case "a": {
      const href = safeHref(token.attrGet("href"), linkSchemes);
      const title = token.attrGet("title");
      return { ...(href ? { href } : {}), ...(title ? { title } : {}) };
    }
    case "ol": {
      const start = Number(token.attrGet("start") ?? 1);
      return start !== 1 && Number.isFinite(start) ? { start } : {};
    }
    case "th":
    case "td": {
      const align = /text-align:(left|center|right)/.exec(token.attrGet("style") ?? "")?.[1];
      return align ? { align: align as MdAttrs["align"] } : {};
    }
    default:
      return {};
  }
}

/** Turns list items that start "[ ] " or "[x] " into task items, dropping the marker from their text. */
function markTasks(nodes: MdNode[]): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    if (node.kind !== "element") continue;
    markTasks(node.children);
    if (node.tag !== "li") continue;
    const first = node.children[0];
    const lead = first?.kind === "element" && (first.tag === "p" || first.tag === "tight") ? first.children[0] : undefined;
    if (lead?.kind !== "text") continue;
    const match = TASK.exec(lead.text);
    if (!match) continue;
    (first as { children: MdNode[] }).children[0] = { kind: "text", text: lead.text.slice(match[0].length) };
    nodes[i] = { ...node, attrs: { ...node.attrs, task: match[1] !== " " } };
  }
}
