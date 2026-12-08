import { Badge } from "@mindattic/electron-react";
import { Terminal, useTerminalSession, type TerminalHandle } from "@mindattic/electron-react/rich";
import { useEffect, useRef } from "react";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";

function EchoSession() {
  const terminal = useRef<TerminalHandle>(null);
  const session = useTerminalSession({
    terminal,
    outputEvent: "terminal.output",
    inputMethod: "terminal.input",
    resizeMethod: "terminal.resize",
    sessionId: "demo",
  });
  return (
    <div className="gallery-stack">
      <Badge kind={session.online ? "good" : "warn"}>{session.online ? "online" : "offline, input held"}</Badge>
      <div className="gallery-terminal">
        <Terminal handle={terminal} label="Echo shell" {...session.terminalProps} />
      </div>
    </div>
  );
}

function LocalOutput() {
  const terminal = useRef<TerminalHandle>(null);
  useEffect(() => {
    const colors = [31, 32, 33, 34, 35, 36]
      .map((code) => `\x1b[${String(code)}mcolor ${String(code)}\x1b[0m`)
      .join("  ");
    terminal.current?.writeln("Written by the page through the handle, no backend:");
    terminal.current?.writeln(colors);
    terminal.current?.writeln("\x1b[1mbold\x1b[0m \x1b[4munderline\x1b[0m https://mindattic.com");
  }, []);
  return (
    <div className="gallery-terminal">
      <Terminal handle={terminal} label="Local output" />
    </div>
  );
}

const states: readonly ControlState[] = [
  {
    name: "echo session",
    note: "Through the demo backend: type help",
    render: () => <EchoSession />,
    snippet: `const terminal = useRef<TerminalHandle>(null);
const session = useTerminalSession({ terminal, outputEvent: "terminal.output", inputMethod: "terminal.input", resizeMethod: "terminal.resize" });
<Terminal handle={terminal} label="Shell" {...session.terminalProps} />`,
  },
  {
    name: "written locally",
    note: "ANSI colours from the theme's tokens",
    render: () => <LocalOutput />,
    snippet: `terminal.current?.writeln("\\x1b[32mok\\x1b[0m");`,
  },
];

const page: ControlPageProps = {
  title: "Terminal",
  description:
    "xterm.js themed from the tokens, bound to a backend session with useTerminalSession: output events in, keystrokes, paste and size out.",
  sections: [
    { id: "terminal-states", title: "Terminal", content: <StateMatrix states={states} minCellWidth="30rem" /> },
  ],
};

export default function TerminalPage() {
  return <ControlPage {...page} />;
}
