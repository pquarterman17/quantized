// What the Action bar shows and for which window (GUI redesign step 4.1). Lazy: only the window layout's subtree and
// the worksheet and map panes read it. Session state: nothing here is saved.
//
// THE TARGET. The app's focus names plot windows only, so "the window the user is working in" is the FRONT one
// (lib/figureTarget, the rule every figure command follows). The Data window is a worksheet that is not in that list:
// pressing it makes it the target until a plot-family window is pressed or comes to the front. Style, Analysis and
// the tools never take the bar: they work ON the target.

import { create } from "zustand";

import { frontWindow, onScreen, type FigureTargetState } from "../lib/figureTarget";
import type { PlotWindow } from "../lib/plotview";
import type { WindowRef } from "../lib/windowLayout/types";

export type BarKind = "plot" | "worksheet" | "map" | "snapshot" | "panel" | "none";
export interface BarTarget {
  kind: BarKind;
  /** The layout ref (`plot:<id>` or `data`), null when no window is in front. */
  ref: string | null;
}

interface ActionBarState {
  /** The window whose set the bar shows. */
  target: BarTarget;
  /** The element a worksheet or map pane draws its set into. */
  slot: HTMLElement | null;
  /** The ref of the pane drawing into `slot` now (the bar shows the idle set until one does). */
  claimed: string | null;
  /** The keyboard move mode's banner takes over the bar while it lasts. */
  moving: { ref: WindowRef; title: string } | null;
  /** A view the window layout cannot show yet: a notice takes over the bar. */
  notice: string | null;
  /** The front window (id and z) when the Data window was last pressed; null when it does not hold the bar. */
  dataOver: string | null;
}

export const NO_TARGET: BarTarget = { kind: "none", ref: null };
export const useActionBar = create<ActionBarState>(() => ({
  target: NO_TARGET, slot: null, claimed: null, moving: null, notice: null, dataOver: null,
}));

const stamp = (w: PlotWindow | null): string => (w ? `${w.id}:${w.z}` : "none");

type TargetState = FigureTargetState & { windowLayout: { placements: Partial<Record<string, { open: boolean }>> } | null };

/** The window the bar acts on. Pure. */
export function barTargetOf(s: TargetState, dataOver: string | null): BarTarget {
  const front = frontWindow(onScreen(s));
  if (dataOver !== null && dataOver === stamp(front) && s.windowLayout?.placements.data?.open === true) return { kind: "worksheet", ref: "data" };
  return front ? { kind: front.kind, ref: `plot:${front.id}` } : NO_TARGET;
}

/** A press or keyboard focus landed in `ref`: Data takes the bar, a plot-family window gives it back. */
export function noteBarFocus(ref: string, s: TargetState): void {
  if (ref === "data") useActionBar.setState({ dataOver: stamp(frontWindow(onScreen(s))) });
  else if (ref.startsWith("plot:")) useActionBar.setState({ dataOver: null });
}
