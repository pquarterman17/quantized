// Shared keyboard-focus behaviour for the app's modal overlays (P3.3
// "keyboard reachability, focus, order, cancel"). Before this module every
// backdrop dialog hand-rolled its own answer, and the 2026-09-18 audit found
// the same three holes repeated across fifteen of them:
//
//  1. Nothing moved focus INTO the dialog. Several dialogs then put their
//     Escape handler on the dialog box's React `onKeyDown` — which only ever
//     fires when focus is already inside — so Escape was simply dead for
//     anyone who had not clicked a field first (ParamDialog with zero fields,
//     PlotRecipeApplyDialog, QuickPlotWithDialog).
//  2. Nothing trapped Tab. The backdrop blocks the POINTER, never the
//     keyboard, so Tab from the last control walked straight out of the modal
//     into the dimmed page behind it and kept going.
//  3. Nothing gave focus back on close, so dismissing any dialog dropped the
//     caller onto <body> — and `useGlobalShortcuts`' window-level
//     Delete/Backspace handler treats <body> as fair game.
//
// `ConfirmDialog` already solved (1) and (3) for itself, with reasoning and
// tests attached to the exact choices it makes (focus Cancel, not the
// destructive button; skip the restore when the confirmed action removed its
// own trigger). It is NOT rewritten onto this module — it only adopts
// `useFocusTrap` for the one thing it lacked.
//
// No new dependency: this is ~100 lines of DOM, not a focus-trap package.

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { APP_ROOT_FOCUS_SELECTOR } from "../../lib/appRoot";
import { isTopModal, registerModal, releaseModal } from "../../lib/modalInert";
import { SCROLL_OUT_FOCUS_SELECTOR } from "../../lib/scrollOutFocus";
import { useOpenerCapture } from "./openerCapture";
import { watchDocuments } from "../../lib/focusedDoc";
import { isHtml, listen, ownerDoc } from "../../lib/ownDocument";

// Deliberately NOT filtered by visibility/offsetParent. jsdom performs no
// layout, so every element reports zero size and `offsetParent === null`; a
// visibility filter would make this return an empty list under test while
// behaving differently in a browser, which is the worst of both. `hidden` and
// `aria-hidden` are attribute-level and do work in both, so those are checked.
//
// Round 2 (review NIT 8): the first cut listed only the five classic form
// controls, so a `[contenteditable]` rich-text field, an embedded `iframe`, a
// `<summary>` disclosure or a media element with controls was invisible to
// the trap — Tab wrapped straight past it, and while the dialog was open that
// control could not be reached from the keyboard at all. No dialog fixed here
// renders one today; the selector is widened now rather than when R1 extends
// the trap to the eight remaining dialogs.
const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[contenteditable]:not([contenteditable="false"])',
  "iframe",
  "summary",
  "audio[controls]",
  "video[controls]",
  "[tabindex]",
]
  // A roving-tabindex strip (the tablists, lib/tabListKeys) leaves its
  // unselected tabs at -1: not Tab stops, so the trap must not count them as
  // its wrap ends either — Shift+Tab from the selected tab escaped otherwise.
  .map((s) => `${s}:not([tabindex="-1"])`)
  .join(",");

/** True when `el` — or anything between it and `root` — is hidden by
 *  attribute. Round 2 (review NIT 9): the first cut asked only the element
 *  itself, so a focusable inside an `aria-hidden` wrapper still counted as a
 *  Tab stop, which is exactly what that attribute exists to deny. The walk
 *  stops AT `root` and may not pass it: a dialog whose own chrome sits inside
 *  an `aria-hidden` region must still trap Tab among its controls rather than
 *  report having none.
 *
 *  Round 3 (review NIT 10) found this moved only the WRAP boundary: a hidden
 *  focusable BETWEEN the two ends was still an ordinary Tab stop. R8 closes
 *  that in the trap itself (`nextStop` below), with no `inert` needed. */
function hiddenWithin(el: HTMLElement, root: HTMLElement): boolean {
  const stop = root.parentElement;
  for (let n: HTMLElement | null = el; n !== null && n !== stop; n = n.parentElement) {
    if (n.hasAttribute("hidden") || n.getAttribute("aria-hidden") === "true") return true;
  }
  return false;
}

/** Focusable descendants of `root`, in DOM order (which is Tab order here —
 *  no dialog in this app uses a positive `tabindex`). */
export function focusablesIn(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !hiddenWithin(el, root));
}

/** The first of `list` a Tab (or Shift+Tab, `back`) from `from` reaches in
 *  DOM order, skipping the rest of `from`'s own radio group — the browser
 *  gives a whole group ONE Tab stop, so its siblings are never the next stop. */
function nextStop(list: HTMLElement[], from: HTMLElement, back: boolean): HTMLElement | undefined {
  const dir = back ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  const group = isHtml(from, "input") && from.type === "radio" && from.name ? from.name : null;
  return (back ? [...list].reverse() : list).find(
    (el) =>
      (from.compareDocumentPosition(el) & dir) !== 0 &&
      !(group && isHtml(el, "input") && el.type === "radio" && el.name === group),
  );
}

/** Where focus goes when a surface closes and the element it was opened from
 *  is gone. NOT `<body>`: body focus is the documented data-loss path
 *  (`lib/focusGuard.ts` — `useGlobalShortcuts`' Delete/Backspace treats body
 *  as fair game), and it is a keyboard dead end besides.
 *
 *  First choice is the spot the Library's own focus-loss fallback already uses
 *  (`lib/scrollOutFocus.ts`): a `tabIndex={-1}` list container that catches
 *  orphaned focus and whose own keydown resumes arrow navigation from the
 *  roving item — a waypoint, not a dead end.
 *
 *  Round 3 (review finding 4): that container is rendered only by the three
 *  VIRTUALIZED Library renderers, so with zero rows — or while Details' search
 *  branch is behind its `Suspense` fallback — there was nothing to match and
 *  this silently did nothing, landing the user on `<body>` while the records
 *  promised otherwise. The shell root (`lib/appRoot.ts`) is the second choice
 *  and always exists in the real app.
 *
 *  LAST RESORT, documented rather than silent: in a harness that renders
 *  neither (a bare unit test, an embedded widget) nothing is focusable and the
 *  browser's own `<body>` fallback stands. */
function focusSafeLanding(doc: Document): void {
  const landing =
    doc.querySelector<HTMLElement>(SCROLL_OUT_FOCUS_SELECTOR)
    ?? doc.querySelector<HTMLElement>(APP_ROOT_FOCUS_SELECTOR);
  landing?.focus();
}

/* WHICH TRAP ACTS. Round 2 (review finding 3): every open trap listens on
 * `document` in capture and pulls focus back whenever it is outside ITS OWN
 * root, so with two open they fought over every Tab and Tab was dead. Only
 * ONE trap may act: the active modal, which `lib/modalInert.ts` also keeps
 * live while it makes everything else `inert` — one answer for both, asked of
 * `isTopModal`, so the Tab trap and the inert background cannot disagree.
 *
 * "Active" is the dialog OPENED LAST, which `lib/escapeStack.ts` already
 * ranks Escape by and which modalInert also PAINTS on top (it stamps each open
 * backdrop's z-index in open order). Round 3 (NIT 6) had ordered by component
 * MOUNT order, and equal-z backdrops painted in TREE order; R12/R16 measured
 * both disagreeing with each other and with Escape in Chromium (2026-09-25):
 * Preferences, kept mounted after its first close, reopened over Help painted
 * on top but ranked below — inert and dead to the pointer — and `?` in Help
 * opened Shortcuts UNDERNEATH Help, where the first Escape closed it unseen.
 * One order — open order — now drives Escape, Tab, `inert` and paint. */

/** Keep Tab / Shift+Tab inside `ref` while `open`. Moves focus only when it
 *  would otherwise leave or land on a hidden stop (R8); an ordinary Tab
 *  between two visible controls is untouched.
 *
 *  Listens in the CAPTURE phase on `document` for two reasons: it must also
 *  catch a Tab pressed while focus has already leaked outside the dialog
 *  (pull it back rather than let it wander on), and no component in this app
 *  handles Tab itself except `useWindowCommands`' Ctrl+Tab, which this ignores
 *  because a plain `Tab` check excludes it. A `defaultPrevented` Tab is left
 *  alone regardless, so a future owner of the key still wins. */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, open: boolean): void {
  // R12: while the trap is live the background is `inert`, walked from the
  // active (newest-opened, painted on top) open dialog.
  //
  // A LAYOUT effect, deliberately, for three orderings it buys:
  //  * It registers in the same commit that inserts the dialog, before
  //    `lib/modalInert.ts`'s MutationObserver can see that insertion — so a
  //    dialog mounting over another (a lazy body resolving over Preferences)
  //    is never judged as background by the previous dialog's walk, not
  //    even for a microtask (pinned by modalInertMutations.test.tsx).
  //  * On OPEN it runs before every passive effect, including the ones that
  //    move focus in. HTML's focus-fixup rule lets an engine blur a focused
  //    element once an ancestor is `inert` (Chromium 141 measured not to,
  //    yet), so every dialog remembers its opener during RENDER
  //    (`useOpenerCapture`), never in an effect.
  //  * On CLOSE it lifts `inert` before any passive cleanup restores focus;
  //    focusing into a still-inert background would silently do nothing.
  useLayoutEffect(() => {
    if (!open) return;
    registerModal(ref);
    return () => releaseModal(ref);
  }, [ref, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // A dialog stacked on top owns Tab (see WHICH TRAP ACTS above).
      if (!isTopModal(ref)) return;
      if (e.key !== "Tab" || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const root = ref.current;
      if (!root) return;
      const items = focusablesIn(root);
      // A dialog with nothing focusable still must not leak Tab to the page
      // behind it; park focus on the container (it carries tabIndex={-1}).
      if (items.length === 0) {
        e.preventDefault();
        root.focus();
        return;
      }
      const wrapTo = e.shiftKey ? items[items.length - 1] : items[0];
      const active = ownerDoc(root).activeElement as HTMLElement | null;
      if (!active || !root.contains(active)) {
        e.preventDefault();
        wrapTo.focus();
        return;
      }
      // Where the browser's own Tab would land. A visible control inside the
      // dialog keeps the native move; nothing (the end of the dialog) or a
      // hidden stop is taken over: the next VISIBLE stop, else wrap (R8).
      const natural = nextStop(Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)), active, e.shiftKey);
      if (natural && !hiddenWithin(natural, root)) return;
      e.preventDefault();
      (nextStop(items, active, e.shiftKey) ?? wrapTo).focus();
    };
    // The trap listens in the document the dialog stands in (a dialog opened in a window of its own has its own).
    return listen(ownerDoc(ref.current), "keydown", onKey, true);
  }, [ref, open]);
}

/** Hand focus back from a closing surface. Exported through the hook below
 *  rather than directly, so both the unmount backstop and an eager call from
 *  a close handler go through the SAME rules.
 *
 *  Round 2 (review NIT 6): do not YANK focus. If the user has already moved
 *  on to a live control OUTSIDE the surface — a toast action, a field behind
 *  a non-modal panel — that is where they want to be, and the close is not
 *  what put them there. `<body>` (or nothing) is the opposite case: the DOM
 *  dropped focus as the surface unmounted, and this restore is all that
 *  stands between the user and a keyboard dead end. It also makes the eager
 *  and backstop calls idempotent: once focus is back on the opener, the
 *  second call sees a live control outside the surface and does nothing. */
function restoreFocusTo(cameFrom: HTMLElement | null, root: HTMLElement | null): void {
  const doc = ownerDoc(root ?? cameFrom);
  const active = doc.activeElement as HTMLElement | null;
  const dropped = active === null || active === doc.body;
  if (!dropped && !(root && root.contains(active))) return;
  // `isConnected` matches ConfirmDialog: a surface whose action removed its
  // own trigger must not reach for a detached node — it lands on the shared
  // safe spot instead of being left on <body>.
  // A menu-launched dialog's opener is the menu item, unmounted with the menu:
  // fall back to the trigger that menu was opened from (`qzMenuReturn`, set by ContextMenu).
  const target = cameFrom?.isConnected ? cameFrom : (cameFrom as (HTMLElement & { qzMenuReturn?: HTMLElement }) | null)?.qzMenuReturn;
  swallowEnterActivation(doc);
  if (target?.isConnected) target.focus();
  else focusSafeLanding(doc);
}

/** A dialog that closes on an Enter KEYDOWN hands focus back to its opener before the browser has
 *  dispatched that Enter's keypress; the keypress default then clicks the button that now has focus
 *  and reopens the dialog (acceptance pass 13, B2). While an Enter is down and its keypress has not
 *  been seen, cancel that one keypress when focus is restored. A close from a click, Escape, or after
 *  the keypress is untouched. */
let enterAwaitingKeypress = false;
if (typeof document !== "undefined") {
  watchDocuments((doc, added) => {
    const on = added ? listen : unlisten;
    on(doc, "keydown", noteEnterDown, true);
    on(doc, "keypress", noteEnterPress, true);
    on(doc, "keyup", noteEnterPress, true);
  });
}
function noteEnterDown(e: KeyboardEvent): void { enterAwaitingKeypress = e.key === "Enter"; }
function noteEnterPress(): void { enterAwaitingKeypress = false; }
function unlisten(doc: Document, type: "keydown" | "keypress" | "keyup", fn: (e: KeyboardEvent) => void, capture: boolean): void {
  doc.removeEventListener(type, fn as EventListener, capture);
}
function swallowEnterActivation(doc: Document): void {
  if (!enterAwaitingKeypress) return;
  const stop = (e: Event) => e.preventDefault();
  doc.addEventListener("keypress", stop, { capture: true, once: true });
  setTimeout(() => doc.removeEventListener("keypress", stop, true), 0);
}

// `useOpenerCapture` (render-time opener read) lives in the leaf
// `./openerCapture.ts` so the EAGER CommandPalette can share it without
// pulling this lazy seam into the entry chunk (R2); re-exported for importers.
export { useOpenerCapture };

/** Remember where focus came FROM when `open` goes true, and give it back
 *  when the surface closes or unmounts. Shared by `useDialogFocus` and by
 *  `ToolWindow` (round 2, review finding 1: the workshop host started taking
 *  focus on mount and gave none back, so Escape-closing a panel left the user
 *  on `<body>` with the global Delete binding live).
 *
 *  Returns an EAGER restore for a close handler to call just before it tears
 *  the surface down. The unmount cleanup alone is not enough: React runs a
 *  deleted tree's passive destroy in a later flush, so between the DOM
 *  removal and that flush focus sits on `<body>` — exactly the window
 *  `useGlobalShortcuts`' Delete/Backspace binding is dangerous in. Measured in
 *  jsdom: after an Escape-close the panel was gone and `activeElement` was
 *  still `<body>`, with the cleanup not yet run. Moving focus first, inside
 *  the same handler that triggers the removal, is the pattern
 *  `lib/focusGuard.ts`'s `removeRowSafely` already documents — the browser's
 *  "focus reverts to body on unmount" never gets a turn. The cleanup stays as
 *  the backstop for every other way a surface can close.
 *
 *  The opener is read during the RENDER that opens the surface, not in the
 *  effect — `useOpenerCapture` above owns that rule and argues it out. */
export function useOpenerRestore(ref: RefObject<HTMLElement | null>, open: boolean, captured?: RefObject<HTMLElement | null>): () => void {
  const own = useOpenerCapture(open);
  const opener = captured ?? own; // a surface drawn one commit after it was asked for passes what was latched at the ask
  // R5: the `open` of the latest COMMIT, written in the layout phase so the
  // passive cleanup below reads it. See that cleanup for why.
  const committedOpen = useRef(open);
  useLayoutEffect(() => {
    committedOpen.current = open;
  });

  useEffect(() => {
    if (!open) return;
    const cameFrom = opener.current;
    // `root` is captured at effect time because by cleanup time React has
    // already detached the ref.
    const root = ref.current;
    return () => {
      // R5: StrictMode's dev-only effect replay runs this cleanup with the
      // surface still committed open and still in the document, then re-runs
      // the effect; restoring here bounced focus through the opener mid-open.
      // A real close has either committed `open` false or removed the root.
      if (committedOpen.current && root?.isConnected) return;
      restoreFocusTo(cameFrom, root);
    };
    // `opener` is a ref, so its identity never changes; it is listed only
    // because the hook comes from `useOpenerCapture` and the exhaustive-deps
    // rule cannot see that.
  }, [ref, open, opener]);

  // R12: the eager call runs while the surface is still open, i.e. while the
  // background — the opener included — is still `inert`, where `focus()` is
  // refused. Releasing this surface's modal first is what lets the restore
  // land; the unmount cleanup's own release is then an idempotent resync.
  // For a non-modal surface (ToolWindow) it is a no-op resync.
  return useCallback(() => {
    releaseModal(ref);
    restoreFocusTo(opener.current, ref.current);
  }, [ref, opener]);
}

/** The whole modal-dialog contract: trap Tab, move focus in on open, and give
 *  it back to the opener on close.
 *
 *  Focus-in is SKIPPED when focus is already inside `ref` — an `autoFocus`
 *  field (ParamDialog's first row) or a dialog's own more considered choice
 *  has already run by the time this effect fires, and overriding it would
 *  silently undo it. Otherwise the first focusable control is taken, falling
 *  back to the container itself (needs `tabIndex={-1}`) for a dialog that has
 *  none. */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, open: boolean): () => void {
  useFocusTrap(ref, open);
  const restore = useOpenerRestore(ref, open);

  useEffect(() => {
    if (!open) return;
    const root = ref.current;
    const at = ownerDoc(root).activeElement;
    if (root && !(at && root.contains(at))) {
      // preventScroll: the first control of a long, scrolling sheet (the shortcuts list's Close button) is at its END; focusing it
      // scrolled the dialog open at the bottom, past its title. It opens at the top; the user scrolls or Tabs as they choose.
      (focusablesIn(root)[0] ?? root).focus({ preventScroll: true });
    }
  }, [ref, open]);
  return restore;
}
