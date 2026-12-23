// Reflectometry workspace: what a drag on the sample strip or the SLD plot is doing right now. The panes read it to hold the
// plot's scales still, to throttle the live curves instead of waiting for quiet, and to show the one-line readout.

import { create } from "zustand";

/** The ranges the plot showed when the drag began, held until it ends. */
export interface Frozen {
  x: readonly [number, number];
  y: readonly [number, number];
  y2?: readonly [number, number];
}

export type ReadoutKind = "hint" | "value" | "refusal";

interface DragState {
  /** A drag (pointer or keys) is going on. */
  active: boolean;
  frozen: Frozen | null;
  readout: { kind: ReadoutKind; text: string } | null;
  /** The handle the pointer would grab (the plot's), so it can be drawn lit before the press. */
  hover: string | null;
  /** The fit on show when a drag first changed the model after it: that fit is out of date and the plots follow the model instead
   *  (until a newer fit replaces it). Null: no drag since the fit on show. */
  fitDragged: object | null;
}

export const useReflDrag = create<DragState>(() => ({ active: false, frozen: null, readout: null, hover: null, fitDragged: null }));

export const setDrag = (p: Partial<DragState>): void => useReflDrag.setState(p);

let refusalTimer: ReturnType<typeof setTimeout> | null = null;

/** The reason a handle cannot move, shown for a few seconds. */
export function refuse(text: string): void {
  if (refusalTimer) clearTimeout(refusalTimer);
  setDrag({ readout: { kind: "refusal", text } });
  refusalTimer = setTimeout(() => {
    refusalTimer = null;
    if (useReflDrag.getState().readout?.kind === "refusal") setDrag({ readout: null });
  }, 5000);
}

/** Tests only. */
export function resetDragForTests(): void {
  if (refusalTimer) clearTimeout(refusalTimer);
  refusalTimer = null;
  useReflDrag.setState({ active: false, frozen: null, readout: null, hover: null, fitDragged: null });
}
