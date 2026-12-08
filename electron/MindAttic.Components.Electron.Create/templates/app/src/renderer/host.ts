import { createHostHooks } from "@mindattic/electron-react";
import contract from "../../contract";

export const { useHostState, useHostCall, useHostEvent } = createHostHooks(contract);
