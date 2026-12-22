import type { IpcRenderer } from 'electron';
import { IpcChannel } from '../main/ipcChannels.js';

/** Why the window is closing: its own close, the app quitting, or Windows logging off or shutting down. */
export type CloseReason = 'close' | 'quit' | 'sessionEnd';

export interface CloseRequest {
  /** On `sessionEnd`, save without asking: the answer is ignored and Windows doesn't wait. */
  readonly reason: CloseReason;
  /**
   * Call before showing the person a question: it brings the window to the front and lifts the time limit
   * (`createApp({ closeTimeoutMs })`, 10 seconds by default), after which the window closes without an answer.
   */
  hold(): void;
}

/** Answers whether the window may close. A handler that throws keeps it open, unless it throws twice in a row. */
export type CloseRequestHandler = (request: CloseRequest) => 'close' | 'stay' | Promise<'close' | 'stay'>;

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- lets each caller type its listener's arguments
type Listen = <A extends unknown[]>(channel: string, listener: (...args: A) => void) => () => void;

/** `window.onCloseRequest`: asks each handler in turn; the first `stay` keeps the window open. */
export function createCloseRequests(
  ipc: Pick<IpcRenderer, 'invoke'>,
  listen: Listen,
): (handler: CloseRequestHandler) => () => void {
  const handlers = new Set<{ readonly run: CloseRequestHandler }>();
  let listening = false;
  let current: { readonly id: number; held: boolean } | undefined;

  const report = (error: unknown): void => { console.error('onCloseRequest:', error); };
  const answer = (id: number, value: 'close' | 'stay' | 'hold' | 'failed'): void => {
    ipc.invoke(IpcChannel.windowCloseAnswer, id, value).catch(report);
  };
  const setActive = (active: boolean): void => {
    ipc.invoke(IpcChannel.windowCloseGuard, active).catch(report);
  };

  const ask = async (id: number, reason: CloseReason): Promise<void> => {
    if (current?.id === id) {
      if (current.held) answer(id, 'hold');
      return;
    }
    const request = { id, held: false };
    if (reason !== 'sessionEnd') current = request;
    const hold = (): void => {
      if (current !== request) return;
      request.held = true;
      answer(id, 'hold');
    };
    let result: 'close' | 'stay' | 'failed' = 'close';
    try {
      for (const handler of [...handlers]) {
        if ((await handler.run({ reason, hold })) === 'stay') {
          result = 'stay';
          break;
        }
      }
    } catch (error) {
      report(error);
      result = 'failed';
    }
    if (current === request) current = undefined;
    if (reason !== 'sessionEnd') answer(id, result);
  };

  return (run) => {
    if (!listening) {
      listening = true;
      listen<[number, CloseReason]>(IpcChannel.windowCloseRequested, (id, reason) => { void ask(id, reason); });
    }
    const entry = { run };
    handlers.add(entry);
    if (handlers.size === 1) setActive(true);
    return () => {
      if (handlers.delete(entry) && handlers.size === 0) setActive(false);
    };
  };
}
