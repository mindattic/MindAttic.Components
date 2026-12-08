import { Badge, Button, Card, FormRow, Textbox } from "@mindattic/electron-react";
import { ThemePicker } from "@mindattic/electron-shell";
import { useState } from "react";
import { useHostCall, useHostEvent, useHostState } from "../host";

/** The Gallery's start page: the theme picker and the demo backend's method, state path and events, live. */
export function Home() {
  const counter = useHostState("demo.counter");
  const echo = useHostCall("demo.echo");
  const [text, setText] = useState("Hello from the renderer");
  const [lastLog, setLastLog] = useState<string>();
  useHostEvent("log", (entry) => {
    setLastLog(`${entry.level} ${entry.source}: ${entry.message}`);
  });

  return (
    <div className="gallery-home">
      <h1>MindAttic Gallery</h1>
      <p>Every kit control in each of its states. Pick a theme here or in Settings and every page re-themes.</p>
      <Card title="Theme">
        <ThemePicker />
      </Card>
      <Card title="Demo backend" subtitle="An in-process Node host in main, on the Bridge protocol">
        <p>
          Counter <Badge>{counter ? counter.value : "connecting"}</Badge>
          {counter && <> since {new Date(counter.startedAt).toLocaleTimeString()}</>}
        </p>
        <p>Last log event: {lastLog ?? "waiting"}</p>
        <FormRow label="Echo">
          <Textbox value={text} onValueChange={setText} />
        </FormRow>
        <Button busy={echo.loading} onClick={() => void echo.call({ text })}>
          Echo
        </Button>
        {echo.data && (
          <p>
            Host echoed &ldquo;{echo.data.text}&rdquo; at {new Date(echo.data.receivedAt).toLocaleTimeString()}
          </p>
        )}
        {echo.error && <p role="alert">{echo.error.message}</p>}
      </Card>
    </div>
  );
}
