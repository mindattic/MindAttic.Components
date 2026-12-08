import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useBridge } from "../../hooks/BridgeProvider.js";
import { useConnectionState } from "../../hooks/useConnectionState.js";
import { useHostEvent } from "../../hooks/useHostEvent.js";
import type { TerminalHandle, TerminalSize } from "./Terminal.js";
import { TerminalSession } from "./TerminalSession.js";

export interface TerminalSessionOptions {
  /** The Terminal's handle. */
  readonly terminal: RefObject<TerminalHandle | null>;
  /** The host event (without the `event.` prefix) that carries output, e.g. "terminal.output". */
  readonly outputEvent: string;
  /** The host method that takes input: called with { sessionId, data }. */
  readonly inputMethod: string;
  /** The host method that takes the size: called with { sessionId, cols, rows }. Leave out if the PTY has none. */
  readonly resizeMethod?: string;
  /** Which backend session this terminal shows; output events for other sessions are ignored. */
  readonly sessionId?: string;
  /**
   * The output text in an event's payload, or undefined to ignore it. Default: payload.data when payload.sessionId
   * is absent or equals sessionId.
   */
  readonly selectOutput?: (payload: Record<string, unknown>) => string | undefined;
}

export interface TerminalSessionBinding {
  /** Spread onto <Terminal>: onInput and onSizeChange. */
  readonly terminalProps: {
    readonly onInput: (data: string) => void;
    readonly onSizeChange: (size: TerminalSize) => void;
  };
  /** False while the connection is away; input typed meanwhile is held and sent on reconnect. */
  readonly online: boolean;
}

/**
 * Binds a Terminal to a backend PTY over the Bridge: output from a host event is written once per animation frame,
 * keystrokes, paste and resize go to host methods, and input is held while the connection is reconnecting. The
 * event and method names are options, so any backend's terminal works.
 */
export function useTerminalSession({
  terminal,
  outputEvent,
  inputMethod,
  resizeMethod,
  sessionId,
  selectOutput,
}: TerminalSessionOptions): TerminalSessionBinding {
  const { api } = useBridge();
  const online = useConnectionState().state === "open";
  const target = useRef({ inputMethod, resizeMethod, sessionId, selectOutput });
  target.current = { inputMethod, resizeMethod, sessionId, selectOutput };

  const [session] = useState(
    () =>
      new TerminalSession({
        write: (data) => terminal.current?.write(data),
        sendInput: (data) => {
          const { inputMethod: method, sessionId: id } = target.current;
          return api.call(method as never, { sessionId: id, data } as never);
        },
        sendResize: ({ cols, rows }) => {
          const { resizeMethod: method, sessionId: id } = target.current;
          return method ? api.call(method as never, { sessionId: id, cols, rows } as never) : Promise.resolve();
        },
      }),
  );

  useEffect(() => session.setOnline(online), [session, online]);
  useEffect(() => () => session.dispose(), [session]);

  useHostEvent<Record<string, unknown>>(outputEvent, (payload) => {
    const { selectOutput: select, sessionId: id } = target.current;
    const data = select ? select(payload) : defaultOutput(payload, id);
    if (data) session.output(data);
  });

  const onInput = useCallback((data: string) => session.input(data), [session]);
  const onSizeChange = useCallback((size: TerminalSize) => session.resize(size), [session]);
  return { terminalProps: { onInput, onSizeChange }, online };
}

function defaultOutput(payload: Record<string, unknown>, sessionId: string | undefined): string | undefined {
  if (payload == null || typeof payload.data !== "string") return undefined;
  if (sessionId !== undefined && payload.sessionId !== undefined && payload.sessionId !== sessionId) return undefined;
  return payload.data;
}
