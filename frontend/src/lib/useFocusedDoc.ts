// The document the user is in, live: for a component that shows where they are looking (the toast stack).
import { useSyncExternalStore } from "react";

import { focusedDoc, subscribeFocusedDoc } from "./focusedDoc";

export const useFocusedDoc = (): Document => useSyncExternalStore(subscribeFocusedDoc, focusedDoc, () => document);
