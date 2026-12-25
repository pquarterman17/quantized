// Maximize for the window layout (GUI redesign 4.2). A floating graph uses the store's own maximized state (it is saved
// and undoable, as in the classic layout). A DOCKED window is only drawn over the whole desk for now: its place, share
// and neighbours are untouched, it is not remounted, and nothing about it is saved.

import { create } from "zustand";

import type { WindowRef } from "../lib/windowLayout/types";
import { useApp } from "./useApp";

export const useLayoutMaximize = create<{ ref: WindowRef | null }>(() => ({ ref: null }));

const plotOf = (ref: WindowRef) => useApp.getState().plotWindows.find((w) => `plot:${w.id}` === ref);
const slotOf = (ref: WindowRef) => useApp.getState().windowLayout?.placements[ref]?.slot ?? null;

/** Can this window be maximized where it is? A floating panel or tool resizes itself; Style is a side panel. */
export const canMaximize = (ref: WindowRef, docked: boolean): boolean => ref !== "style" && (docked || ref.startsWith("plot:"));

export function toggleMaximizeRef(ref: WindowRef): void {
  if (!canMaximize(ref, slotOf(ref) !== null)) return;
  if (slotOf(ref) !== null) return useLayoutMaximize.setState((s) => ({ ref: s.ref === ref ? null : ref }));
  const win = plotOf(ref);
  if (win) useApp.getState().toggleMaximizeWindow(win.id);
}

/** Another docked window is wanted (a press, F6, the Library): it is under the maximized one, so that one steps back. */
export function restoreFor(ref: WindowRef): void {
  const max = useLayoutMaximize.getState().ref;
  if (max !== null && max !== ref && slotOf(ref) !== null) useLayoutMaximize.setState({ ref: null });
}

/** Is the window maximized, docked or floating? */
export function useIsMaximized(ref: WindowRef): boolean {
  const docked = useLayoutMaximize((s) => s.ref === ref);
  const floating = useApp((s) => s.windowLayout?.placements[ref]?.slot === null && s.plotWindows.some((w) => `plot:${w.id}` === ref && w.winState === "maximized"));
  return docked || floating;
}
