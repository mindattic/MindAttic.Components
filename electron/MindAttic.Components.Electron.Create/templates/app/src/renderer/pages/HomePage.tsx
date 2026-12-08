import { Button, EmptyState } from "@mindattic/electron-react";
import { useHostCall, useHostState } from "../host";

export function HomePage() {
  const status = useHostState("app.status");
  const greet = useHostCall("app.greet");
  return (
    <EmptyState
      title={greet.data?.text ?? "__PRODUCT__"}
      description={status ? `Greetings since ${status.startedAt}: ${status.greetings}` : "Connecting to the backend..."}
      actions={
        <Button disabled={greet.loading} onClick={() => void greet.call({ name: "__PRODUCT__" })}>
          Say hello
        </Button>
      }
    />
  );
}
