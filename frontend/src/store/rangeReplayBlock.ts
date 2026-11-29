// A reopened result whose recorded subset range no longer fits is REFUSED, never widened (decision 6): the tool shows
// the reason and will not run. The refusal lasts until the user answers it, either with another range (the key of the
// tool's range changes) or with "Whole data", which releases it: a deliberate choice to run on every row. It is kept
// here, per tool, so the range section (whose "Whole data" button is the release) and the tool's own hook
// (components/workshops/analysisselection/useRestoredRange) see the same one. Session state; lazy with the tools.

import { create } from "zustand";

interface RangeReplayBlockState {
  /** By tool id: the key of the range the refusal was made under, and why. */
  blocked: Readonly<Record<string, { key: string; reason: string }>>;
  block: (toolId: string, key: string, reason: string) => void;
  release: (toolId: string) => void;
}

export const useRangeReplayBlock = create<RangeReplayBlockState>((set) => ({
  blocked: {},
  block: (toolId, key, reason) => set((state) => ({ blocked: { ...state.blocked, [toolId]: { key, reason } } })),
  release: (toolId) => set((state) => {
    if (!state.blocked[toolId]) return state;
    const { [toolId]: _released, ...rest } = state.blocked;
    return { blocked: rest };
  }),
}));
