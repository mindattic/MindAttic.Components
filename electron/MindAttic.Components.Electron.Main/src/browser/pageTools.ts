import { clipboard, Menu, type ContextMenuParams, type MenuItemConstructorOptions, type WebContents } from "electron";
import { browserUrl, zoomStep } from "./browserOptions.js";

/** What a view's right-click menu and keys need to know about, and ask of, the view. */
export interface PageToolsHost {
  /** While true the person can't move the page: Back, Forward and Reload are off. */
  locked(): boolean;
  finding(): boolean;
  reload(): void;
  openFind(): void;
  closeFind(): void;
}

function template(contents: WebContents, host: PageToolsHost, params: ContextMenuParams): MenuItemConstructorOptions[] {
  const history = contents.navigationHistory;
  const locked = host.locked();
  // Asked again on the click: the lock can start while the menu is open.
  const unlocked = (move: () => void) => (): void => { if (!host.locked()) move(); };
  const items: MenuItemConstructorOptions[] = [
    { label: "Back", enabled: !locked && history.canGoBack(), click: unlocked(() => { history.goBack(); }) },
    { label: "Forward", enabled: !locked && history.canGoForward(), click: unlocked(() => { history.goForward(); }) },
    { label: "Reload", enabled: !locked, click: unlocked(() => { host.reload(); }) },
  ];
  const { editFlags, isEditable, selectionText, linkURL } = params;
  if (isEditable || selectionText !== "") {
    items.push({ type: "separator" });
    if (isEditable) items.push({ label: "Cut", enabled: editFlags.canCut, click: () => { contents.cut(); } });
    items.push({ label: "Copy", enabled: editFlags.canCopy, click: () => { contents.copy(); } });
    if (isEditable) items.push({ label: "Paste", enabled: editFlags.canPaste, click: () => { contents.paste(); } });
    items.push({ label: "Select all", enabled: editFlags.canSelectAll, click: () => { contents.selectAll(); } });
  }
  const link = browserUrl(linkURL);
  if (link !== undefined && link !== "about:blank") {
    items.push({ type: "separator" }, { label: "Copy link address", click: () => { void Promise.resolve(clipboard.writeText(link)); } });
  }
  items.push({ type: "separator" }, { label: "Find...", click: () => { host.openFind(); } });
  return items;
}

/** Keys that move a page: an app menu's own accelerators would do it behind the lock. */
function moves(input: Electron.Input): boolean {
  const key = input.key.toLowerCase();
  if (key === "f5" || key === "browserback" || key === "browserforward" || key === "browserrefresh") return true;
  if (input.alt) return key === "arrowleft" || key === "arrowright";
  return (input.control || input.meta) && key === "r";
}

function zoomDirection({ key, code }: Electron.Input): -1 | 0 | 1 | undefined {
  if (key === "+" || key === "=" || code === "NumpadAdd") return 1;
  if (key === "-" || key === "_" || code === "NumpadSubtract") return -1;
  if (key === "0" || code === "Numpad0") return 0;
  return undefined;
}

/**
 * Gives a view's page what a browser does and Electron doesn't: a right-click menu, Ctrl+F, and zoom by Ctrl+Plus,
 * Ctrl+Minus, Ctrl+0 and Ctrl+wheel. Zoom is the page's alone; the app's window keeps its own.
 */
export function watchPageTools(contents: WebContents, host: PageToolsHost): void {
  const zoom = (direction: -1 | 0 | 1): void => { contents.setZoomFactor(zoomStep(contents.getZoomFactor(), direction)); };
  contents.on("context-menu", (_event, params) => {
    Menu.buildFromTemplate(template(contents, host, params)).popup();
  });
  contents.on("zoom-changed", (_event, direction) => { zoom(direction === "in" ? 1 : -1); });
  contents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    if (host.locked() && moves(input)) {
      event.preventDefault();
      return;
    }
    // The page gets its Escape too.
    if (input.key === "Escape" && host.finding()) host.closeFind();
    // Alt as well is AltGr, which types characters.
    if (!(input.control || input.meta) || input.alt) return;
    if (input.key.toLowerCase() === "f" && !input.shift) {
      event.preventDefault();
      host.openFind();
      return;
    }
    const direction = zoomDirection(input);
    if (direction === undefined) return;
    event.preventDefault();
    zoom(direction);
  });
}
