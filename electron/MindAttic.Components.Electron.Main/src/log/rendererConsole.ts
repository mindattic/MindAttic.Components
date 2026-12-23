import type { WebContents } from "electron";
import type { LogLevel, MindAtticLogger } from "./logger.js";
import { pageAddress, withPageAddresses } from "./pageAddress.js";

const CONSOLE_LEVEL: Record<string, LogLevel> = { debug: "debug", info: "info", warning: "warn", error: "error" };

/**
 * Forwards a renderer's console output (its uncaught errors and unhandled rejections reach the console as errors),
 * preload failures, crashes and hangs into the log under the `renderer` category. Addresses in them are cut to
 * scheme, host and path.
 */
export function forwardRendererConsole(contents: WebContents, logger: MindAtticLogger): void {
  contents.on("console-message", (event) => {
    const source = event.sourceId ? ` (${withPageAddresses(event.sourceId)}:${String(event.lineNumber)})` : "";
    logger.write(CONSOLE_LEVEL[event.level] ?? "info", "renderer", `${withPageAddresses(event.message)}${source}`);
  });
  contents.on("preload-error", (_event, preloadPath, error) => {
    logger.error("renderer", `The preload ${preloadPath} failed.`, { error });
  });
  contents.on("render-process-gone", (_event, details) => {
    logger.error("renderer", `The renderer process is gone: ${details.reason} (exit code ${String(details.exitCode)}).`);
  });
  contents.on("unresponsive", () => { logger.warn("renderer", "The renderer stopped responding."); });
  contents.on("responsive", () => { logger.info("renderer", "The renderer is responding again."); });
  contents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
    if (isMainFrame) logger.error("renderer", `${pageAddress(url)} failed to load: ${description} (${String(code)}).`);
  });
}
