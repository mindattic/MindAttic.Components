import { createNodeHost } from "@mindattic/electron-bridge/node";
import type { ParamsOf, ResultOf, StateOf } from "@mindattic/electron-bridge/contract";
import { createApp } from "@mindattic/electron-main";
import type contract from "../../contract";

type Contract = typeof contract;

const host = createNodeHost({ name: "__APP__.NodeHost" });
host.setState("app.status", { startedAt: new Date().toISOString(), greetings: 0 });
host.mapMethod<ParamsOf<Contract, "app.greet">, ResultOf<Contract, "app.greet">>("app.greet", ({ name }) => {
  host.updateState<StateOf<Contract, "app.status">>("app.status", (status) => ({
    startedAt: status?.startedAt ?? new Date().toISOString(),
    greetings: (status?.greetings ?? 0) + 1,
  }));
  return { text: `Hello, ${name}.` };
});

await createApp({
  name: "__NAME__",
  title: "__TITLE__",
  protocol: "__SCHEME__",
  logName: "__APP__",
  bridgeEndpoint: host.endpoint(),
});
