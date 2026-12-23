// Move a layout window out to a desktop window of its own, or bring it back (plans/MULTI_WINDOW_PLAN.md step 4).
// Only the Style window and the tool windows: plots, Data and Analysis stay (steps 5 and 9). The layout is never
// touched: a tool's window steps aside by itself (LayoutToolWindow) and Style is simply not drawn while it is out
// (isShown), so a saved project, the autosave and Undo all keep the place it comes back to.

import type { WindowRef } from "../../../lib/windowLayout/types";
import { togglePopOut } from "../../../store/popouts";
import { toolIdOf } from "../../../store/windowLayoutActions";

/** The id a pop-out of `ref` goes by, or null when this window cannot go out. */
export const popOutIdOf = (ref: WindowRef): string | null => toolIdOf(ref) ?? (ref === "style" ? "style" : null);

export function popOutRef(ref: WindowRef, title: string): void {
  const id = popOutIdOf(ref);
  if (id !== null) togglePopOut(id, title);
}
