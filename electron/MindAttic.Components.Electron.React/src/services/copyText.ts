import { toast } from "../controls/Toast/toastStore.js";

/**
 * Puts `text` on the clipboard and answers whether it got there. A refused copy (no permission, or a page served
 * without https, which has no clipboard) shows an error toast instead of failing silently.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    toast({ id: "ma-copy-failed", kind: "error", message: "Couldn't copy to the clipboard.", copyable: false });
    return false;
  }
}
