// Open state of File > Project properties (components/workshops/notes/ProjectPropertiesDialog.tsx), a tiny bridge like workbookPropertiesDialog.ts.

import { create } from "zustand";

export const useProjectProperties = create<{ open: boolean; show: () => void; close: () => void }>((set) => ({
  open: false,
  show: () => set({ open: true }),
  close: () => set({ open: false }),
}));
