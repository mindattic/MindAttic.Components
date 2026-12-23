import { urlOrigin } from "../urlOrigin.js";

/** What every app's own pages may do unasked: put text on the clipboard, which the kit's Copy buttons need. */
export const DEFAULT_PERMISSIONS: readonly string[] = ["clipboard-sanitized-write"];

/**
 * Answers whether `permission` is granted to the page at `url`: only to `appOrigin`, and only when it is in
 * DEFAULT_PERMISSIONS or `allowed`. Reading the clipboard is a permission of its own (`clipboard-read`) and stays denied.
 */
export function permissionRule(
  appOrigin: string,
  allowed: readonly string[] = [],
): (permission: string, url: string | undefined) => boolean {
  const permitted = new Set([...DEFAULT_PERMISSIONS, ...allowed]);
  return (permission, url) => permitted.has(permission) && !!url && urlOrigin(url) === appOrigin;
}
