// Move a layout window out to a desktop window of its own, or bring it back (plans/MULTI_WINDOW_PLAN.md step 4).
// Only the Style window and the tool windows: plots, Data and Analysis stay (steps 5 and 9).

import { useApp } from "../../../store/useApp";
import { togglePopOut } from "../../../store/popouts";
import type { WindowRef } from "../../../lib/windowLayout/types";
import { dockRef, floatRef, toolIdOf } from "../../../store/windowLayoutActions";

/** The id a pop-out of `ref` goes by, or null when this window cannot go out. */
export const popOutIdOf = (ref: WindowRef): string | null => toolIdOf(ref) ?? (ref === "style" ? "style" : null);

export function popOutRef(ref: WindowRef, title: string): void {
  const id = popOutIdOf(ref);
  if (id === null) return;
  // A tool's layout window steps aside by itself (LayoutToolWindow). Style is floated first, so a frame of its own
  // can go out; it docks again where it was when it comes back.
  const slot = ref === "style" ? useApp.getState().windowLayout?.placements[ref]?.slot : undefined;
  if (slot) floatRef(ref);
  togglePopOut(id, title, slot ? () => dockRef(ref, slot) : undefined);
}
