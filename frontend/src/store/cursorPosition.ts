// Where the pointer is on the focused graph, for the status bar. A store of its own: it changes with every pointer
// move, and only the status bar's own small part reads it. Written by Stage/CursorPosition (lazy).

import { create } from "zustand";

export interface CursorText {
  x: string;
  y: string;
  /** The nearest curve's label, when one is close to the pointer. */
  curve: string | null;
}

export const useCursorPosition = /* @__PURE__ */ create<{ at: CursorText | null }>(() => ({ at: null }));
