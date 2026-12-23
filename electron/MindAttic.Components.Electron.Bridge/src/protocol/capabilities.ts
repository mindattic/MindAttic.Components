/** The capability flags every client offers by default (PROTOCOL.md section 3). */
export const CAPABILITIES = ['cancel', 'state', 'state.patch', 'state.resume', 'events', 'shutdown'] as const;

/**
 * The flag of Main's own connection, which answers the host's requests (PROTOCOL.md section 4.1). It is not in
 * `CAPABILITIES`: no client offers it unless told to, and Main's relay removes it from a renderer's hello.
 */
export const MAIN_REQUESTS_CAPABILITY = 'main.requests';

export type Capability = (typeof CAPABILITIES)[number] | typeof MAIN_REQUESTS_CAPABILITY;

/** True when `name` is a flag this package knows. Unknown names are ignored, never an error. */
export function isCapability(name: string): name is Capability {
  return name === MAIN_REQUESTS_CAPABILITY || (CAPABILITIES as readonly string[]).includes(name);
}

/** The effective set: the flags both sides list. */
export function effectiveCapabilities(client: readonly string[], host: readonly string[]): ReadonlySet<Capability> {
  const hostSet = new Set(host);
  return new Set(client.filter((name): name is Capability => isCapability(name) && hostSet.has(name)));
}
