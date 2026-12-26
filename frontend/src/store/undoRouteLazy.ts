// The eager handle on ./undoRoute (what Ctrl+Z and Ctrl+Shift+Z do), fetched at startup. A key pressed before it is in
// waits for it, in order: guessing meanwhile could undo an import behind a zoom. Stamping the steps is eager
// (./historyNav, ./viewHistory), so nothing done before it arrives is out of order.

import { lastSeq } from "./historyNav";
import { lazyActions } from "./lazyActions";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

export interface UndoRoute {
  /** `at`: `lastSeq()` when the key was pressed. */
  undoLast: (at: number) => void;
  redoLast: (at: number) => void;
}

/** Filled by ./undoRoute: what the next Undo (or Redo) would name, null when there is nothing. */
export const undoRoute: { label?: (s: AppState, redo?: boolean) => string | null } = {};

const lazy = /* @__PURE__ */ lazyActions<UndoRoute, keyof UndoRoute>(
  ["undoLast", "redoLast"],
  () => import("./undoRoute"),
  () => toast("Undo could not load; nothing was changed. Reload to try again.", "danger"),
);
export const undoLast = (): void => lazy.actions.undoLast(lastSeq());
export const redoLast = (): void => lazy.actions.redoLast(lastSeq());
export const warmUndoRoute = lazy.warm;
export const resetUndoRouteForTests = lazy.resetForTests;
