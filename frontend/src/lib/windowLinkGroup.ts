// Put a graph window in a chosen cross-window sync group (the title menu's
// radio; the title-bar button still cycles). Lazy: only that menu imports it.

import { useApp } from "../store/useApp";
import { forceHydrate } from "../store/windowHydration";

/** Join group `group`, or leave all of them (null), as one undo step. */
export function setLinkGroup(id: string, group: number | null): void {
  forceHydrate(id); // a linked window needs its live plot to sync with
  useApp.getState().recordHistory("change window link");
  useApp.setState((s) => ({ plotWindows: s.plotWindows.map((w) => (w.id === id ? { ...w, linkGroup: group } : w)) }));
}
