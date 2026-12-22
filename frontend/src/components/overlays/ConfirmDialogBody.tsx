// Promise-based confirm dialog: askConfirm(title, message?, confirmLabel?, danger?)
// resolves true on confirm, false on cancel / backdrop / Escape. A styled,
// on-brand alternative to window.confirm for destructive actions (Remove all,
// …). Modeled on ParamDialog's promise+zustand pattern.
//
// This is the dialog's BODY, a lazy chunk since bundle diet slice 8
// (plans/BUNDLE_HEADROOM.md). `askConfirm` and its store live in
// `store/confirmDialog.ts`; mount the thin gate `ConfirmDialog.tsx` at the app
// root (next to <ParamDialog/>), which loads this module on the first ask.
// Never import this file statically from an eagerly reachable module --
// `architecture.test.ts`'s SEAMS guard fails the build if you do.

import { useEffect, useId, useRef } from "react";

import { Button } from "../primitives";
import { useEscapeSurface } from "../../lib/escapeStack";
import { useConfirm } from "../../store/confirmDialog";
import { useFocusTrap, useOpenerCapture } from "./useDialogFocus";
import { DialogSurface } from "./DialogSurface";
import { watchDocuments } from "../../lib/focusedDoc";
import { ownerWin } from "../../lib/ownDocument";

export default function ConfirmDialog() {
  const title = useConfirm((s) => s.title);
  const message = useConfirm((s) => s.message);
  const confirmLabel = useConfirm((s) => s.confirmLabel);
  const danger = useConfirm((s) => s.danger);
  const resolve = useConfirm((s) => s.resolve);
  const close = useConfirm((s) => s.close);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const messageId = useId();

  // P3.3: the ONE gap this dialog had. Focus-in and restore below were already
  // built and are deliberately left alone (their choices — Cancel first, the
  // `isConnected` guard — are argued out in the comments there and pinned by
  // tests). Tab from the confirm button used to walk out of an `aria-modal`
  // dialog into the page behind the backdrop; now it wraps to Cancel.
  useFocusTrap(dialogRef, title !== null);

  // The opener, captured during the render that OPENS the dialog. This dialog
  // keeps its own restore RULES (argued out below) but not its own capture:
  // R12's background `inert` lands in `useFocusTrap`'s layout effect, before
  // the focus effect below runs, and HTML's focus-fixup rule lets a browser
  // blur the opener then — so the effect-time read this used to do could
  // remember <body>.
  const openerRef = useOpenerCapture(title !== null);

  // Enter confirms, Escape cancels — captured before app-level shortcuts so the
  // dialog owns those keys while open (capture phase + stopPropagation).
  //
  // `e.repeat` is ignored, and that is a safety guard rather than a nicety.
  // This listener mounts in an effect AFTER the dialog renders, so a user who
  // opened the dialog by holding Enter on the triggering button — or who
  // leans on Enter because nothing appeared to happen — has the very next
  // auto-repeat land here as a CONFIRM, before they have read the question.
  // On a delete that cannot be undone, that is the whole safeguard bypassed.
  // NARROWED 2026-09-19 (BUG-018, P3.3 round 9). The paragraph above is true
  // only over a NON-dialog surface, and it now describes ENTER alone.
  // `stopPropagation()` does not stop a same-node, same-phase sibling, so
  // while a second backdrop dialog was open above this one, ONE Escape both
  // dismissed that dialog AND silently resolved this confirmation `false`.
  // ESCAPE therefore moved to the ordered registry's `modal` layer below;
  // ENTER stays here, because the `e.repeat` safeguard and the
  // "a focused button activates itself" rule are about this dialog's own
  // destructive-action gate and have nothing to do with the Escape ladder.
  useEffect(() => {
    if (title === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      e.stopPropagation(); // this dialog owns Enter while it is open
      if (e.repeat) {
        e.preventDefault();
        return;
      }
      // Enter must NOT mean "confirm" while a button has focus, or it
      // overrides the button the user is actually on. Focus now lands on
      // Cancel, so treating Enter as confirm here would turn the safest
      // keyboard gesture in the dialog into the destructive one — the exact
      // opposite of what moving focus there was for. Let the browser activate
      // whatever is focused instead.
      if ((e.target as HTMLElement | null)?.closest?.("button")) return;
      e.preventDefault();
      // A DANGER confirm (an irreversible action, or the P2.5 "Create despite
      // unit mismatch" override) is never confirmed by a bare Enter from
      // outside the button row: the user must press the danger button itself
      // (focus it and Enter/Space, or click). Focus lands on Cancel, so the
      // ordinary keyboard path still works — Tab to the button, then Enter.
      if (danger) return;
      resolve?.(true);
      close();
    };
    return watchDocuments((doc, added) => { // every window the app is shown in (the others are inert while this stands)
      if (added) ownerWin(doc).addEventListener("keydown", onKey, true);
      else ownerWin(doc).removeEventListener("keydown", onKey, true);
    });
  }, [title, resolve, close, danger]);

  // Escape always cancels — now as a `modal` surface in `lib/escapeStack.ts`,
  // so a dialog opened ON TOP of a pending confirmation takes the first
  // Escape and this one stays pending for the second (BUG-018). The
  // registry's own `event.repeat` guard replaces the one removed above for
  // this key.
  useEscapeSurface(
    "modal",
    () => {
      resolve?.(false);
      close();
      return true;
    },
    title !== null,
  );

  // Move focus INTO the dialog, onto Cancel — the safe choice, so a stray
  // Space/Enter on the newly focused control dismisses rather than destroys.
  // Without this, focus stays on the button behind the backdrop and a screen
  // reader is never taken to the question at all.
  useEffect(() => {
    if (title === null) return;
    // Remember where focus came from so closing can give it back -- cancel a
    // delete and without it you are dumped out of the list you were working
    // in. Read at RENDER time (`openerRef` above), not here: see there.
    const cameFrom = openerRef.current;
    // Cancel is the FIRST button in the row, so this is the safe default: a
    // stray Space/Enter on it dismisses rather than destroys. Queried through
    // the container because the shared `Button` primitive does not forward a
    // ref, and widening that primitive for one caller is not worth it.
    dialogRef.current?.querySelector("button")?.focus();
    return () => {
      // The case worth rescuing is a CANCEL, where the trigger is still on
      // screen. A confirmed destructive action usually removes its own
      // trigger, and `isConnected` keeps the restore from reaching for it --
      // pinned by "does not reach for a trigger the confirmed action removed",
      // which spies on the detached node. (Focusing it would be a silent
      // no-op, so the EFFECT is unobservable; the CALL is not, which is what
      // makes the guard testable rather than a matter of trust.)
      // A menu-launched confirm's opener is the menu item, unmounted with its
      // menu: go back to the trigger that menu opened from (UX10 P2-2).
      const target = cameFrom?.isConnected ? cameFrom : (cameFrom as (HTMLElement & { qzMenuReturn?: HTMLElement }) | null)?.qzMenuReturn;
      if (target?.isConnected) target.focus();
    };
    // `openerRef` is a ref with a stable identity; it is listed only because
    // the exhaustive-deps rule cannot see that through `useOpenerCapture`.
  }, [title, openerRef]);

  if (title === null) return null;

  const finish = (ok: boolean) => {
    resolve?.(ok);
    close();
  };

  return (
    <DialogSurface>
    <div className="qz-overlay-backdrop" onMouseDown={() => finish(false)}>
      {/* role/labelledby so assistive tech announces this as a dialog and
          reads the question. Without them the backdrop is just a div, and the
          only gate on an irreversible delete is invisible. NO `aria-modal`
          (R12): it hid the app's live regions for as long as the dialog was
          open. Modality is `lib/modalInert.ts`'s background `inert`, and
          `architecture.test.ts` keeps the attribute out. UX10-D: a
          confirm question is an `alertdialog`, which also announces its
          message; UX10 P2-3's `aria-modal` request is deferred for that R12
          reason (owner to confirm). */}
      <div
        className="qzk-glass qz-dialog"
        role="alertdialog"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        ref={dialogRef}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id={titleId}>{title}</h2>
        {/* pre-line: a multi-line message (the P2.5 transform review lists
            one warning per line) keeps its line breaks. */}
        {message && <p id={messageId} style={{ whiteSpace: "pre-line" }}>{message}</p>}
        {/* #17: a destructive confirm is SEPARATED from Cancel rather than
            sitting flush against it as an equal-width twin -- order stays
            secondary-first/primary-last, but the irreversible button is no
            longer one stray pixel away from the safe one. */}
        <div className={danger ? "qz-btn-row qz-btn-row--danger" : "qz-btn-row"}>
          <Button onClick={() => finish(false)}>Cancel</Button>
          {danger && <span className="qz-btn-row-gap" data-testid="destructive-gap" aria-hidden="true" />}
          <Button variant={danger ? "danger" : "primary"} onClick={() => finish(true)}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
    </DialogSurface>
  );
}
