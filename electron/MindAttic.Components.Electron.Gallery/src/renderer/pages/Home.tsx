import { Badge, Button, FormRow, Textbox } from "@mindattic/electron-react";
import { ThemePicker } from "@mindattic/electron-shell";
import { useState } from "react";
import { ControlPage, StateMatrix } from "../gallery";
import { useHostCall, useHostEvent, useHostState } from "../host";

function DemoBackend() {
  const counter = useHostState("demo.counter");
  const echo = useHostCall("demo.echo");
  const [text, setText] = useState("Hello from the renderer");
  const [lastLog, setLastLog] = useState<string>();
  useHostEvent("log", (entry) => {
    setLastLog(`${entry.level} ${entry.source}: ${entry.message}`);
  });

  return (
    <StateMatrix
      minCellWidth="20rem"
      states={[
        {
          name: "state path",
          note: "demo.counter ticks once a second",
          render: () => (
            <>
              <Badge kind={counter ? "good" : "busy"}>{counter ? counter.value : "connecting"}</Badge>
              {counter && <span>since {new Date(counter.startedAt).toLocaleTimeString()}</span>}
            </>
          ),
          snippet: `const counter = useHostState("demo.counter");`,
        },
        {
          name: "event",
          note: "log arrives every 1.5 s",
          render: () => <span>{lastLog ?? "waiting"}</span>,
          snippet: `useHostEvent("log", (entry) => setLastLog(entry.message));`,
        },
        {
          name: "method",
          note: "demo.echo",
          render: () => (
            <>
              <FormRow label="Text" layout="vertical">
                <Textbox value={text} onValueChange={setText} />
              </FormRow>
              <Button busy={echo.loading} onClick={() => void echo.call({ text })}>
                Echo
              </Button>
              {echo.data && (
                <span>
                  Echoed &ldquo;{echo.data.text}&rdquo; at {new Date(echo.data.receivedAt).toLocaleTimeString()}
                </span>
              )}
              {echo.error && <span role="alert">{echo.error.message}</span>}
            </>
          ),
          snippet: `const echo = useHostCall("demo.echo");\n<Button busy={echo.loading} onClick={() => void echo.call({ text })}>Echo</Button>`,
        },
      ]}
    />
  );
}

/** The Gallery's start page: the theme picker and the demo backend's state path, event and method, live. */
export function Home() {
  return (
    <ControlPage
      title="MindAttic Gallery"
      description="Every kit control in each of its states, beside the code that makes it. Pick a theme here or in Settings and every page re-themes; each page can also show dark and light side by side."
      sections={[
        { id: "theme", title: "Theme", content: <ThemePicker /> },
        {
          id: "backend",
          title: "Demo backend",
          description: "An in-process Node host in main serves the Gallery's contract over the Bridge protocol.",
          content: <DemoBackend />,
        },
      ]}
    />
  );
}
