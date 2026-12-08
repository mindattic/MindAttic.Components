import type { TransportFactory } from '@mindattic/electron-bridge';
import { transportPair } from '@mindattic/electron-bridge/node';
import type { FakeHost } from './FakeHost.js';

/**
 * A TransportFactory that connects a BridgeClient to `host` in memory, through the same protocol, call log and faults
 * as its socket: a renderer unit test needs no socket and no `start()`.
 *
 *   const client = new BridgeClient({ transport: memoryTransport(host), token: host.token });
 */
export function memoryTransport(host: FakeHost): TransportFactory {
  return async () => {
    const [client, server] = transportPair();
    await host.accept(server);
    return client;
  };
}
