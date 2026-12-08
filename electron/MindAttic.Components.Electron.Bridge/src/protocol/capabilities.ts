/** Every capability flag protocol 1 defines (PROTOCOL.md section 3). */
export const CAPABILITIES = ['cancel', 'state', 'state.patch', 'state.resume', 'events', 'shutdown'] as const;

export type Capability = (typeof CAPABILITIES)[number];

/** True when `name` is a flag this package knows. Unknown names are ignored, never an error. */
export function isCapability(name: string): name is Capability {
  return (CAPABILITIES as readonly string[]).includes(name);
}

/** The effective set: the flags both sides list. */
export function effectiveCapabilities(client: readonly string[], host: readonly string[]): ReadonlySet<Capability> {
  const hostSet = new Set(host);
  return new Set(client.filter((name): name is Capability => isCapability(name) && hostSet.has(name)));
}
