/** What `mindattic-electron dev` was asked to run: the app folder, if one was named, and the app's own arguments. */
export interface DevArgs {
  folder: string | undefined;
  appArgs: string[];
}

/**
 * Splits what follows `dev` on the command line. A first argument that isn't an option is the app folder; everything
 * after it goes to the app unread. `--` is optional because npm removes it: `npm run dev -- --tour` arrives here as
 * `--tour`. An app argument that isn't an option and comes first needs it: `npm run dev -- -- file.txt`.
 */
export function parseDevArgs(args: readonly string[]): DevArgs {
  const [first] = args;
  const folder = first === undefined || first.startsWith("-") ? undefined : first;
  const rest = folder === undefined ? args : args.slice(1);
  return { folder, appArgs: rest[0] === "--" ? rest.slice(1) : [...rest] };
}
