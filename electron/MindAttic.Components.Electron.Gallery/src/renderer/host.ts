import { createHostHooks } from "@mindattic/electron-react";
import contract from "../../contract";

// createHostHooks returns plain functions; HostHooks declares them with method syntax.
// eslint-disable-next-line @typescript-eslint/unbound-method
export const { useHostState, useHostCall, useHostEvent } = createHostHooks(contract);
