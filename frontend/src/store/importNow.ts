// Import files through the store (a drop handler outside a component: components/Stage/graphDrop.ts).

import { useApp } from "./useApp";

export const importNow = (files: File[]): Promise<string[]> => useApp.getState().importFiles(files);
