// The ids of every window that is out, live (the layout's host and float layer read it; the store keeps the set).
import { useSyncExternalStore } from "react";

import { outIds, subscribePopOuts } from "../../../store/popouts";

export const useOutIds = (): readonly string[] => useSyncExternalStore(subscribePopOuts, outIds, outIds);
