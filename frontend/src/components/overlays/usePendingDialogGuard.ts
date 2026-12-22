// While a lazily-loaded promise dialog is ASKED but its body chunk is still
// in flight (bundle diet slice 8), nothing on screen is modal yet -- so keys
// would reach the page behind: an Escape closed the surface under the dialog
// and the dialog then opened anyway, and a second Enter on the triggering
// button asked again. This guard stands in for the dialog during that window
// (the first ask of a session, one localhost fetch):
//   - Escape: a `modal` surface on the ordered registry that cancels the
//     pending ask, exactly as the dialog's own Escape would;
//   - Enter / Space: swallowed in the capture phase (keydown AND keyup --
//     a button activates on Space's keyup), so nothing behind activates;
//   - every other app shortcut: gated by a modal hold (R15,
//     lib/appShortcuts.ts), exactly as the mounted dialog will gate it.
// The body mounts with its own handlers the moment `active` turns false.

import { useLayoutEffect } from "react";

import { holdModal } from "../../lib/appShortcuts";
import { useEscapeSurface } from "../../lib/escapeStack";
import { watchDocuments } from "../../lib/focusedDoc";
import { ownerWin } from "../../lib/ownDocument";

export function usePendingDialogGuard(active: boolean, cancel: () => void): void {
  useEscapeSurface(
    "modal",
    () => {
      cancel();
      return true;
    },
    active,
  );
  // Layout effect: installed in the same commit that opened the ask, before
  // the browser can deliver the next key.
  useLayoutEffect(() => {
    if (!active) return;
    // One handler per guard: a shared module-level function would be deduped
    // by addEventListener, so the first guard to unmount would strip the
    // other's protection (review round 2: params + confirm pending at once).
    const swallowActivation = (e: KeyboardEvent): void => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
    };
    const stop = watchDocuments((doc, added) => {
      const win = ownerWin(doc);
      if (added) {
        win.addEventListener("keydown", swallowActivation, true);
        win.addEventListener("keyup", swallowActivation, true);
      } else {
        win.removeEventListener("keydown", swallowActivation, true);
        win.removeEventListener("keyup", swallowActivation, true);
      }
    });
    // R15: the pending ask counts as an open modal, so the app's shortcuts
    // stand down too (lib/appShortcuts.ts). The handler is this guard's key.
    holdModal(swallowActivation, true);
    return () => {
      holdModal(swallowActivation, false);
      stop();
    };
  }, [active]);
}
