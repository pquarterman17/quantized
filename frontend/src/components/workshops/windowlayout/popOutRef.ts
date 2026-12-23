// Move a layout window out to a desktop window of its own, or bring it back (plans/MULTI_WINDOW_PLAN.md step 4).
// Style, Data, Analysis and the tool windows; plots are step 5b. The layout is never
// touched: a tool's window steps aside by itself (LayoutToolWindow) and Style is simply not drawn while it is out
// (isShown), so a saved project, the autosave and Undo all keep the place it comes back to.

import type { WindowRef } from "../../../lib/windowLayout/types";
import { isSingleWindow, togglePopOut } from "../../../store/popouts";
import { toolIdOf } from "../../../store/windowLayoutActions";

/** The id a pop-out of `ref` goes by, or null when this window cannot go out. */
export const popOutIdOf = (ref: WindowRef): string | null => toolIdOf(ref) ?? (isSingleWindow(ref) ? ref : null);

export function popOutRef(ref: WindowRef, title: string): void {
  const id = popOutIdOf(ref);
  if (id !== null) togglePopOut(id, title);
}
