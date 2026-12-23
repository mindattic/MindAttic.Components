import type {
  AppInfo,
  MindatticBrowserApi,
  MindatticDesktopApi,
  MindatticDialogApi,
  MindatticWindowApi,
  OpenFileOptions,
} from "@mindattic/electron-bridge";

/**
 * What the shell hosting the renderer can do: a fixed record read once at start. A control hides what is off and
 * never calls a ShellApi member whose flag is off; none checks which shell it is in.
 */
export interface ShellCapabilities {
  /** Minimize, maximize and close the window (`ShellApi.window`): the TitleBar's caption buttons. */
  readonly windowControls: boolean;
  /** The OS draws the window's frame and title bar, so the renderer draws no title bar of its own. */
  readonly nativeFrame: boolean;
  /** The app and tray menus and native context menus (`ShellApi.menus`). */
  readonly nativeMenus: boolean;
  /** Native open and save dialogs returning local paths (`ShellApi.dialog`). `pickFiles` works without them. */
  readonly fileDialogs: boolean;
  /** Links in the app's own scheme (`ShellApi.deepLinks`). */
  readonly deepLinks: boolean;
  /** Shortcuts registered with the OS, firing while the app is in the background (`ShellApi.shortcuts`). */
  readonly globalShortcuts: boolean;
  /** System notifications (`ShellApi.notify`); without it, use the in-page toasts. */
  readonly notifications: boolean;
  /** Reading and setting the page's zoom factor (`ShellApi.zoom`). */
  readonly zoom: boolean;
  /** Opening a route in another window (`ShellApi.openWindow`). */
  readonly secondaryWindows: boolean;
  /** The local path of a dropped File (`ShellApi.pathForFile`). */
  readonly droppedFilePaths: boolean;
  /** Web pages shown inside the window (`ShellApi.browser`): EmbeddedBrowser. Electron only. */
  readonly embeddedBrowser?: boolean;
}

/** A file from `pickFiles`: a local path on desktop, the contents in a browser. */
export interface PickedFile {
  readonly name: string;
  /** The local path, when the shell has `fileDialogs`. */
  readonly path?: string;
  /** The contents, when the shell gives no path. */
  readonly file?: File;
}

export interface ShellNotification {
  readonly title: string;
  readonly body?: string;
  /** Called when the person clicks the notification. */
  readonly onClick?: () => void;
}

export interface ShellZoomApi {
  get(): Promise<number>;
  set(factor: number): Promise<void>;
}

/** The runtime versions the shell knows; a browser knows none. */
export interface ShellVersions {
  readonly electron?: string;
  readonly chrome?: string;
  readonly node?: string;
  readonly tauri?: string;
  /** The system webview a Tauri window renders in: "WebView2 142.0.3595.53", "WebKit 605.1.15". */
  readonly webview?: string;
}

/**
 * The one seam between the renderer and the shell hosting it: Electron over the preload's window.mindattic
 * (electronShell), a browser tab over web APIs (browserShell), Tauri over its commands (@mindattic/tauri-shell's
 * tauriShell) or a .NET window's WebView2 over its web messages (@mindattic/webview2-shell's webview2Shell). An
 * optional member is present exactly when its capability flag is on.
 */
export interface ShellApi {
  /** Which shell this is; for the Bridge transport and diagnostics, not for hiding controls (use `capabilities`). */
  readonly kind: "electron" | "browser" | "tauri" | "webview2";
  readonly capabilities: ShellCapabilities;
  readonly window?: MindatticWindowApi;
  readonly dialog?: MindatticDialogApi;
  readonly menus?: Pick<MindatticDesktopApi, "setMenus" | "popupContextMenu" | "onMenuCommand">;
  readonly deepLinks?: Pick<MindatticDesktopApi, "takeDeepLink" | "onDeepLink">;
  readonly shortcuts?: Pick<MindatticDesktopApi, "shortcuts" | "onShortcut" | "onShortcutFailures">;
  readonly zoom?: ShellZoomApi;
  readonly browser?: MindatticBrowserApi;
  readonly versions?: ShellVersions;
  /** Lets the person choose files: the native dialog on desktop, an `<input type="file">` in a browser. Empty when cancelled. */
  pickFiles(options?: OpenFileOptions): Promise<PickedFile[]>;
  /** Opens `url` outside the app: the default browser on desktop, a new tab in a browser. */
  openExternal(url: string): void;
  /** The app's name, version and platform, or undefined when the shell does not know them. */
  appInfo(): Promise<AppInfo | undefined>;
  /** Shows a system notification; resolves whether it was shown. */
  notify?(notification: ShellNotification): Promise<boolean>;
  /** Opens the app's `route` in another window. */
  openWindow?(route: string): Promise<void>;
  /** The local path of a dropped File, or undefined. */
  pathForFile?(file: File): string | undefined;
}
