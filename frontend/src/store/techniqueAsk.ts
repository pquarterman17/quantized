// "Not now" on the "What is this?" banner: the datasets not to ask about again
// this session. A real answer is saved on the dataset instead.

import { create } from "zustand";

export const useTechniqueAsk = create<{ dismissed: readonly string[]; dismiss: (id: string) => void }>((set) => ({
  dismissed: [],
  dismiss: (id) => set((s) => ({ dismissed: [...s.dismissed, id] })),
}));
