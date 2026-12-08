import type { MindatticApi } from "@mindattic/electron-bridge";
import { useShortcut } from "@mindattic/electron-react";
import { useEffect, useMemo } from "react";
import { runCommand } from "../menus/menuBridge.js";
import type { Registry } from "../registry.js";
import { useShell } from "../ShellContext.js";
import { parseAccelerator, toShortcut } from "./accelerator.js";
import { commandApplies, scopeSelector, shortcutBindings, type ShortcutBinding } from "./shortcutRegistry.js";

function CommandShortcut({ binding, registry }: { readonly binding: ShortcutBinding; readonly registry: Registry }) {
  const { command, accelerator, scope } = binding;
  const { mod, ctrl, meta, alt } = parseAccelerator(accelerator);
  useShortcut(
    toShortcut(accelerator),
    (event) => {
      const selector = scopeSelector(scope);
      if (selector && !(event.target instanceof Element && event.target.closest(selector))) return;
      if (!commandApplies(command)) return;
      event.preventDefault();
      event.stopPropagation();
      runCommand(registry, command.id);
    },
    { preventDefault: false, allowInInputs: mod || ctrl || meta || alt },
  );
  return null;
}

/**
 * Binds every command accelerator in the window through useShortcut, in its scope and only while its when() holds,
 * and runs the command named by each shortcut Main fires (createApp({ shortcuts }) with the command's id).
 */
export function CommandsProvider() {
  const { registry } = useShell();
  const bindings = useMemo(() => shortcutBindings(registry), [registry]);

  useEffect(() => {
    const desktop = (globalThis as { mindattic?: MindatticApi }).mindattic?.desktop;
    return desktop?.onShortcut((event) => {
      const command = registry.commands.find((candidate) => candidate.id === event.id);
      if (command && commandApplies(command)) runCommand(registry, command.id);
    });
  }, [registry]);

  return bindings.map((binding) => <CommandShortcut key={binding.command.id} binding={binding} registry={registry} />);
}
