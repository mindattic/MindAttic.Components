import { CommandPalette, usePersistedState, type CommandPaletteItem } from "@mindattic/electron-react";
import { useSyncExternalStore } from "react";
import { definePlugin } from "../contributions.js";
import { runCommand } from "../menus/menuBridge.js";
import { useShell } from "../ShellContext.js";
import { formatAccelerator } from "./accelerator.js";
import { CommandsProvider } from "./CommandsProvider.js";
import { commandApplies } from "./shortcutRegistry.js";

/** What openPalette shows: the app's commands, or a quick pick of its own items. */
export interface PaletteRequest {
  /** Default: every command whose when() holds. */
  readonly items?: readonly CommandPaletteItem[];
  readonly placeholder?: string;
  /** Item ids listed first. Default for commands: the recently run ones. */
  readonly recent?: readonly string[];
}

let current: PaletteRequest | undefined;
const listeners = new Set<() => void>();

function publish(next: PaletteRequest | undefined): void {
  current = next;
  for (const listener of listeners) listener();
}

/** Opens the palette over the app's commands, or over `request.items` as a quick pick. Needs a mounted PaletteHost. */
export function openPalette(request: PaletteRequest = {}): void {
  publish(request);
}

export function closePalette(): void {
  publish(undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The Shell's own commands: "Show All Commands" (CmdOrCtrl+Shift+P). defineApp adds it after the app's plugins. */
export const commandsPlugin = definePlugin({
  name: "@mindattic/electron-shell commands",
  commands: [
    {
      id: "shell.showCommands",
      title: "Show All Commands",
      category: "View",
      accelerator: "CmdOrCtrl+Shift+P",
      run: () => {
        openPalette();
      },
    },
  ],
});

export interface PaletteHostProps {
  /** Prefix for the saved recent commands. Default "ma-shell". */
  readonly persistKey?: string;
  /** How many recent commands are kept. Default 10. */
  readonly maxRecent?: number;
}

/**
 * The command palette and the command shortcuts, mounted once by AppFrame. The palette lists every command whose
 * when() holds, grouped by category with accelerator text, recently run ones first; Enter runs the chosen command.
 */
export function PaletteHost({ persistKey = "ma-shell", maxRecent = 10 }: PaletteHostProps) {
  const { registry } = useShell();
  const request = useSyncExternalStore(subscribe, () => current);
  const [recent, setRecent] = usePersistedState<string[]>(`${persistKey}.commands.recent`, []);

  const commands = request !== undefined && request.items === undefined;
  const items: readonly CommandPaletteItem[] =
    request?.items ??
    (request
      ? registry.commands.filter(commandApplies).map((command) => ({
          id: command.id,
          title: command.title,
          group: command.category,
          accelerator: command.accelerator && formatAccelerator(command.accelerator),
          icon: command.icon,
          disabled: command.enabled?.() === false,
          run: () => void runCommand(registry, command.id),
        }))
      : []);

  return (
    <>
      <CommandsProvider />
      <CommandPalette
        open={request !== undefined}
        onClose={closePalette}
        items={items}
        recent={request?.recent ?? (commands ? recent : [])}
        placeholder={request?.placeholder}
        onRun={(item) => {
          if (commands)
            setRecent((previous) => [item.id, ...previous.filter((id) => id !== item.id)].slice(0, maxRecent));
        }}
      />
    </>
  );
}
