import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { cspMetaTag, webview2Csp, type WebView2CspAdditions, type WebView2CspDirective } from "./csp.js";

export interface WebView2CspOptions {
  /** Fail when the page's CSP meta tag differs from the kit's policy instead of writing it. */
  check?: boolean;
  /** Sources added to the kit's policy, as webview2Csp takes them. */
  csp?: WebView2CspAdditions;
}

const META = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/i;

/**
 * Writes the kit's CSP as a meta tag into the head of the built page at `htmlPath`, or with `check` throws when the
 * page's policy differs or is missing. Answers what it did, for the bin to print.
 */
export function syncWebView2Csp(htmlPath: string, options: WebView2CspOptions = {}): string {
  const path = resolve(htmlPath);
  const html = readFileSync(path, "utf8");
  const policy = webview2Csp(options.csp);
  const held = META.exec(html);
  const current = held?.[1]?.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  if (current === policy) return `${path}: the CSP meta tag is the kit's policy.`;
  if (options.check) {
    throw new Error(
      `${path}: the CSP meta tag differs from the kit's policy.\n  has:  ${current === undefined ? "(none)" : JSON.stringify(current)}\n  kit:  ${policy}\n` +
        "Run mindattic-webview2-csp without --check to write it.",
    );
  }
  const tag = cspMetaTag(policy);
  if (held) {
    writeFileSync(path, html.replace(META, () => tag));
  } else if (/<head[^>]*>/i.test(html)) {
    writeFileSync(path, html.replace(/<head[^>]*>/i, (head) => `${head}\n    ${tag}`));
  } else {
    throw new Error(`${path}: has no <head> to write the CSP meta tag into.`);
  }
  return `${path}: CSP meta tag written.`;
}

/** Reads --csp directive=source arguments into additions. */
export function parseCspArguments(values: readonly string[]): WebView2CspAdditions {
  const additions: Partial<Record<WebView2CspDirective, string[]>> = {};
  for (const value of values) {
    const at = value.indexOf("=");
    if (at <= 0 || at === value.length - 1) throw new Error(`--csp takes directive=source; ${value} is neither.`);
    const name = value.slice(0, at) as WebView2CspDirective;
    (additions[name] ??= []).push(value.slice(at + 1));
  }
  return additions;
}
