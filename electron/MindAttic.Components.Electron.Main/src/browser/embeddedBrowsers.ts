import { IpcChannel } from "@mindattic/electron-bridge/main";
import type { BrowserCommand, BrowserFind, BrowserLayout, BrowserLoadError, BrowserState } from "@mindattic/electron-bridge/preload";
import {
  dialog,
  ipcMain,
  session,
  WebContentsView,
  type BrowserWindow,
  type HandlerDetails,
  type LoadURLOptions,
  type WebContents,
} from "electron";
import type { LogLevel } from "../log/logger.js";
import { pageAddress } from "../log/pageAddress.js";
import { secureWebPreferences } from "../security/webPreferences.js";
import { senderWindow } from "../windows/windowControls.js";
import { browserInstance, browserUrl, findText, partitionFor, windowBounds, type BrowserOptions } from "./browserOptions.js";
import { watchPageTools } from "./pageTools.js";

/** Chromium's "the load was replaced or stopped", which is not a failure to show. */
const ERR_ABORTED = -3;

export interface EmbeddedBrowsersOptions {
  /** The renderer's origin: only its main frames may open and drive a view. */
  readonly origin: string;
  readonly browsers: Readonly<Record<string, BrowserOptions>>;
  readonly log: (level: LogLevel, message: string) => void;
}

interface OpenView {
  readonly name: string;
  readonly instance: string;
  readonly window: BrowserWindow;
  readonly view: WebContentsView;
  /** Kept here: a destroyed view no longer gives them. */
  readonly contents: WebContents;
  readonly targetId: string;
  error?: BrowserLoadError;
  crashed: boolean;
  /** The app has locked navigation, so the page's own menu and keys don't move it either. */
  locked: boolean;
  /** Set while the find bar is open. */
  find?: BrowserFind;
  /** The request whose `found-in-page` counts; 0 when the next search starts anew. */
  findId: number;
}

const NEW_FIND: BrowserFind = { request: 0, text: "", active: 0 };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value)) : {};
}

function layoutOf(value: unknown): BrowserLayout {
  const raw = record(value);
  const [x, y, width, height] = [raw.x, raw.y, raw.width, raw.height].map((part) =>
    typeof part === "number" && Number.isFinite(part) ? part : 0,
  ) as [number, number, number, number];
  return { x, y, width, height, visible: raw.visible === true };
}

/**
 * The web pages shown inside the app's windows (`createApp({ browsers })`): one WebContentsView per window, browser
 * name and instance, placed where the renderer's `<EmbeddedBrowser>` is. A view has no preload, runs sandboxed in its
 * browser's own partition, and lives until it is closed or its window is, so leaving a page of the app doesn't reload
 * it. Its page is a target on the app's DevTools port under `BrowserState.targetId`.
 */
export class EmbeddedBrowsers {
  readonly #open = new Map<string, OpenView>();
  readonly #watched = new WeakSet<BrowserWindow>();
  #creating = false;

  constructor(private readonly options: EmbeddedBrowsersOptions) {
    const { origin } = options;
    ipcMain.handle(IpcChannel.browserAttach, (event, raw: unknown): BrowserState => {
      const request = record(raw);
      return this.#attach(senderWindow(event, origin), request, request.url);
    });
    ipcMain.handle(IpcChannel.browserLayout, (event, ref: unknown, raw: unknown) => {
      const window = senderWindow(event, origin);
      const { name, instance } = this.#spec(record(ref));
      // A layout may cross the view's own close; its state already told the page.
      const view = this.#open.get(this.#key(window, name, instance))?.view;
      if (!view) return;
      const layout = layoutOf(raw);
      const bounds = windowBounds(layout, event.sender.getZoomFactor());
      const visible = layout.visible && bounds.width > 0 && bounds.height > 0;
      if (visible) view.setBounds(bounds);
      view.setVisible(visible);
    });
    ipcMain.handle(IpcChannel.browserCommand, (event, ref: unknown, raw: unknown) => {
      this.#run(this.#view(senderWindow(event, origin), ref), record(raw));
    });
  }

  /** True while a view's web contents is being made, so the app's own window rules skip it. */
  get isCreating(): boolean {
    return this.#creating;
  }

  /** The page of an open view, in `window` or else in any window; undefined when none is open. */
  get(name: string, instance = "", window?: BrowserWindow): WebContents | undefined {
    for (const open of this.#open.values()) {
      if (open.name === name && open.instance === instance && (!window || open.window === window)) return open.contents;
    }
    return undefined;
  }

  #spec(ref: Record<string, unknown>): { name: string; instance: string; spec: BrowserOptions } {
    const name = typeof ref.name === "string" ? ref.name : "";
    const spec = Object.hasOwn(this.options.browsers, name) ? this.options.browsers[name] : undefined;
    if (!spec) throw new Error(`There is no browser "${name}" in createApp({ browsers }).`);
    const instance = browserInstance(ref.instance);
    if (instance === undefined) throw new Error(`Browser "${name}": the instance name is not valid.`);
    return { name, instance, spec };
  }

  #key(window: BrowserWindow, name: string, instance: string): string {
    return `${String(window.id)}/${name}/${instance}`;
  }

  #view(window: BrowserWindow, raw: unknown): OpenView {
    const { name, instance } = this.#spec(record(raw));
    const open = this.#open.get(this.#key(window, name, instance));
    if (!open) throw new Error(`Browser "${name}" is not open in this window.`);
    return open;
  }

  #attach(window: BrowserWindow, ref: Record<string, unknown>, requested: unknown): BrowserState {
    const { name, instance, spec } = this.#spec(ref);
    const key = this.#key(window, name, instance);
    const existing = this.#open.get(key);
    if (existing) return this.#state(existing);

    const url = browserUrl(requested ?? spec.url ?? "about:blank");
    if (url === undefined) throw new Error(`Browser "${name}" opens http(s) addresses only.`);
    const partition = partitionFor(name, spec, instance);
    this.#allowOnly(partition, spec.permissions ?? []);
    const view = this.#create(partition);
    const contents = view.webContents;
    const open: OpenView = {
      name,
      instance,
      window,
      view,
      contents,
      targetId: contents.getOrCreateDevToolsTargetId(),
      crashed: false,
      locked: false,
      findId: 0,
    };
    this.#open.set(key, open);
    this.#watchWindow(window);
    this.#watchPage(key, open, spec);
    view.setVisible(false);
    window.contentView.addChildView(view);
    this.#load(open, url);
    return this.#state(open);
  }

  #create(partition: string): WebContentsView {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- an embedded page gets no preload.
    const { preload, ...secure } = secureWebPreferences("");
    this.#creating = true;
    try {
      // Unthrottled: automation may drive a page while the app shows something else.
      return new WebContentsView({ webPreferences: { ...secure, partition, backgroundThrottling: false } });
    } finally {
      this.#creating = false;
    }
  }

  #allowOnly(partition: string, permissions: readonly string[]): void {
    const allowed = new Set(permissions);
    const target = session.fromPartition(partition);
    target.setPermissionRequestHandler((_contents, permission, callback) => { callback(allowed.has(permission)); });
    target.setPermissionCheckHandler((_contents, permission) => allowed.has(permission));
    target.setDevicePermissionHandler(() => false);
  }

  /** The views go with their window, and hide when its page reloads until the new page places them. */
  #watchWindow(window: BrowserWindow): void {
    if (this.#watched.has(window)) return;
    this.#watched.add(window);
    const own = (): OpenView[] => [...this.#open.values()].filter((open) => open.window === window);
    window.webContents.on("did-start-navigation", (details) => {
      if (details.isMainFrame && !details.isSameDocument) for (const open of own()) open.view.setVisible(false);
    });
    window.once("closed", () => {
      for (const open of own()) if (!open.contents.isDestroyed()) open.contents.close();
    });
  }

  #watchPage(key: string, open: OpenView, spec: BrowserOptions): void {
    const { contents, name } = open;
    const { log } = this.options;
    const changed = (): void => { this.#send(open, this.#state(open)); };
    contents.on("did-start-navigation", (details) => {
      if (details.isMainFrame && !details.isSameDocument) open.error = undefined;
      changed();
    });
    contents.on("did-start-loading", () => {
      open.crashed = false;
      changed();
    });
    contents.on("did-stop-loading", changed);
    contents.on("did-navigate", () => {
      // The bar stays open over the new page, with nothing found in it yet.
      open.findId = 0;
      if (open.find) open.find = { request: open.find.request, text: open.find.text, active: 0 };
      changed();
    });
    contents.on("did-navigate-in-page", changed);
    contents.on("page-title-updated", changed);
    contents.on("found-in-page", (_event, result) => {
      // A later search, a new page or the closed bar supersedes a request.
      if (!open.find || result.requestId !== open.findId || !result.finalUpdate) return;
      open.find = { ...open.find, active: result.activeMatchOrdinal, matches: result.matches };
      changed();
    });
    watchPageTools(contents, {
      locked: () => open.locked,
      finding: () => open.find !== undefined,
      reload: () => { this.#reload(open); },
      openFind: () => {
        // The bar is the app's, so the keyboard has to leave the page for it.
        if (!open.window.isDestroyed()) open.window.webContents.focus();
        this.#openFind(open);
      },
      closeFind: () => { this.#stopFind(open); },
    });
    contents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === ERR_ABORTED) return;
      open.error = { code, description, url };
      log("warn", `${name}: ${pageAddress(url)} failed to load: ${description} (${String(code)}).`);
      changed();
    });
    contents.on("render-process-gone", (_event, details) => {
      if (details.reason === "clean-exit") return;
      open.crashed = true;
      log("error", `${name}: the page's process is gone: ${details.reason} (exit code ${String(details.exitCode)}).`);
      changed();
    });
    contents.once("destroyed", () => {
      this.#open.delete(key);
      if (!open.window.isDestroyed()) open.window.contentView.removeChildView(open.view);
      this.#send(open, {
        ...{ name, instance: open.instance, targetId: open.targetId },
        ...{ url: "", title: "", loading: false, canGoBack: false, canGoForward: false, crashed: false, closed: true },
      });
    });
    contents.setWindowOpenHandler((details) => {
      if (spec.popups !== "deny") this.#openInPane(open, details);
      return { action: "deny" };
    });
    this.#watchDialogs(open, spec.dialogs ?? "show");
  }

  /** Loads a new window's address, and the form it posts, in the same view. */
  #openInPane(open: OpenView, { url, referrer, postBody }: HandlerDetails): void {
    const target = browserUrl(url);
    if (target === undefined || target === "about:blank") {
      this.options.log("warn", `${open.name}: a new window for ${url ? pageAddress(url) : "an empty page"} was refused.`);
      return;
    }
    const boundary = postBody?.boundary ? `; boundary=${postBody.boundary}` : "";
    this.#load(open, target, {
      httpReferrer: referrer,
      ...(postBody
        ? { postData: postBody.data, extraHeaders: `Content-Type: ${postBody.contentType}${boundary}` }
        : {}),
    });
  }

  #watchDialogs(open: OpenView, answer: "show" | "accept"): void {
    const { contents, name, window } = open;
    const { log } = this.options;
    contents.on("will-prevent-unload", (event) => {
      if (answer === "accept") {
        log("info", `${name}: left a page that asked to stay (${pageAddress(contents.getURL())}).`);
        event.preventDefault();
        return;
      }
      const choice = dialog.showMessageBoxSync(window, {
        type: "question",
        message: "Leave this page?",
        detail: "Changes you made on it may not be saved.",
        buttons: ["Leave", "Stay"],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      if (choice === 0) event.preventDefault();
    });
    if (answer !== "accept") return;
    const report = (error: unknown): void => {
      // The view closing ends what is in flight.
      if (!contents.isDestroyed() && !String(error).includes("target closed")) log("warn", `${name}: the page's dialogs can't be answered: ${String(error)}`);
    };
    contents.debugger.on("message", (_event, method, params: { type?: string }) => {
      if (method !== "Page.javascriptDialogOpening") return;
      // Its text is the page's, and may be private.
      log("info", `${name}: accepted the page's ${params.type ?? "dialog"}.`);
      contents.debugger.sendCommand("Page.handleJavaScriptDialog", { accept: true }).catch(report);
    });
    try {
      contents.debugger.attach();
      contents.debugger.sendCommand("Page.enable").catch(report);
    } catch (error) {
      report(error);
    }
  }

  #load(open: OpenView, url: string, options?: LoadURLOptions): void {
    // did-fail-load reports a failed load.
    open.contents.loadURL(url, options).catch(() => undefined);
  }

  #reload(open: OpenView): void {
    // A failed first load leaves nothing in the history to reload.
    if (open.error) this.#load(open, open.error.url);
    else open.contents.reload();
  }

  #openFind(open: OpenView): void {
    const find = open.find ?? NEW_FIND;
    open.find = { ...find, request: find.request + 1 };
    this.#send(open, this.#state(open));
  }

  /** Looks for `text`: the next match (or the one before) of the text already looked for, else the first. */
  #search(open: OpenView, text: string, forward: boolean): void {
    const find = open.find ?? { ...NEW_FIND, request: 1 };
    const again = open.findId !== 0 && find.text === text;
    open.find = again ? find : { request: find.request, text, active: 0 };
    if (text === "") {
      open.findId = 0;
      open.contents.stopFindInPage("clearSelection");
    } else {
      // Electron's findNext means "start a new search".
      open.findId = open.contents.findInPage(text, { forward, findNext: !again });
    }
    this.#send(open, this.#state(open));
  }

  #stopFind(open: OpenView): void {
    open.find = undefined;
    open.findId = 0;
    open.contents.stopFindInPage("clearSelection");
    this.#send(open, this.#state(open));
  }

  #run(open: OpenView, command: Partial<BrowserCommand>): void {
    const { contents } = open;
    const history = contents.navigationHistory;
    switch (command.type) {
      case "navigate": {
        const url = browserUrl(command.url);
        if (url === undefined) throw new Error("Only http and https addresses can be opened here.");
        this.#load(open, url);
        return;
      }
      case "back":
        if (history.canGoBack()) history.goBack();
        return;
      case "forward":
        if (history.canGoForward()) history.goForward();
        return;
      case "reload":
        this.#reload(open);
        return;
      case "stop":
        contents.stop();
        return;
      case "focus":
        contents.focus();
        return;
      case "close":
        contents.close();
        return;
      case "lock":
        open.locked = command.locked === true;
        return;
      // Find doesn't move the page, so the lock doesn't stop it.
      case "openFind":
        this.#openFind(open);
        return;
      case "find": {
        const text = findText(command.text);
        if (text === undefined) throw new Error("That text can't be looked for.");
        this.#search(open, text, command.forward !== false);
        return;
      }
      case "stopFind":
        this.#stopFind(open);
        return;
      default:
        throw new Error("Unknown browser command.");
    }
  }

  #state(open: OpenView): BrowserState {
    const { contents, name, instance, targetId, error, crashed } = open;
    return {
      name,
      instance,
      url: error?.url ?? contents.getURL(),
      title: contents.getTitle(),
      loading: contents.isLoadingMainFrame(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      ...(error ? { error } : {}),
      ...(open.find ? { find: open.find } : {}),
      crashed,
      closed: false,
      targetId,
    };
  }

  #send(open: OpenView, state: BrowserState): void {
    const { window } = open;
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send(IpcChannel.browserState, state);
  }
}
