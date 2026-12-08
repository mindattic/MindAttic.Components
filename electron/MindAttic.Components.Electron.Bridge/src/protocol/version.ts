/** The protocol version this package speaks (PROTOCOL.md section 3). Bumped only for a breaking change. */
export const PROTOCOL_VERSION = 1;

/** The oldest protocol version this package speaks. */
export const MIN_PROTOCOL_VERSION = 1;

/** True when `version` lies in the host's advertised range. */
export function isVersionInRange(version: number, minProtocolVersion: number, protocolVersion: number): boolean {
  return Number.isInteger(version) && version >= minProtocolVersion && version <= protocolVersion;
}
