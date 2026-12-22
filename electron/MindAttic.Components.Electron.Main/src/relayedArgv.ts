/**
 * The command line a second launch sent with its lock request, or `fallback` (the `second-instance` event's own argv)
 * when it sent none. Chromium moves switches ahead of plain values in the event's argv, which parts `--ticket ID`.
 */
export function relayedArgv(additionalData: unknown, fallback: readonly string[]): readonly string[] {
  const argv = additionalData && typeof additionalData === "object" ? (additionalData as { argv?: unknown }).argv : undefined;
  return Array.isArray(argv) && argv.every((arg) => typeof arg === "string") ? argv : fallback;
}
