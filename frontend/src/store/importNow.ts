// Import files through the store (a drop handler outside a component: components/Stage/graphDrop.ts).

import { useApp } from "./useApp";

export const importNow = (files: File[]): Promise<string[]> => useApp.getState().importFiles(files);

/** The store as it is now (a drop handler's "before": components/Stage/graphDrop.ts). */
export const stateNow = () => useApp.getState();
