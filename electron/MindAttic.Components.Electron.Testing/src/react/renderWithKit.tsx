import type { ContractSpec } from '@mindattic/electron-bridge/contract';
import { BridgeProvider, createBridge, KitProvider, type Bridge, type CreateBridgeOptions, type KitProviderProps } from '@mindattic/electron-react';
import { render, type RenderOptions, type RenderResult } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { FakeHost, type FakeHostOptions } from '../fakeHost/FakeHost.js';

export interface RenderWithKitOptions extends Omit<RenderOptions, 'wrapper'> {
  /** The host the renderer talks to; default `new FakeHost(hostOptions)`. */
  readonly host?: FakeHost;
  /** Used when `host` is left out. */
  readonly hostOptions?: FakeHostOptions;
  /** Client and reconnect options; the transport is always the host's in-memory one, the token defaults to the host's. */
  readonly bridge?: Omit<CreateBridgeOptions, 'transport'>;
  /** The app's contract, so calls use its per-method timeouts. */
  readonly contract?: ContractSpec;
  /** KitProvider props; `persist` defaults to false so tests do not share a saved theme. */
  readonly kit?: Omit<KitProviderProps, 'children'>;
}

export interface RenderWithKitResult extends RenderResult {
  readonly host: FakeHost;
  readonly bridge: Bridge;
}

/**
 * Renders `ui` inside KitProvider and BridgeProvider, connected to a FakeHost in memory: no socket and no backend.
 * Unmounting stops the connection and disposes the Bridge.
 *
 *   const { host, findByText } = renderWithKit(<ItemsPage />, { hostOptions: { state: { 'gallery.items': items } } });
 *   host.setState('gallery.items', more);
 *   await findByText('Two');
 */
export function renderWithKit(ui: ReactElement, options: RenderWithKitOptions = {}): RenderWithKitResult {
  const { host = new FakeHost(options.hostOptions), hostOptions: _hostOptions, bridge: bridgeOptions, contract, kit, ...renderOptions } = options;
  const bridge = createBridge({ token: host.token, ...bridgeOptions, transport: host.memory() });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <KitProvider persist={false} {...kit}>
      <BridgeProvider bridge={bridge} {...(contract ? { contract } : {})}>
        {children}
      </BridgeProvider>
    </KitProvider>
  );
  const result = render(ui, { ...renderOptions, wrapper });
  return {
    ...result,
    host,
    bridge,
    unmount: () => {
      result.unmount();
      bridge.dispose();
    },
  };
}
