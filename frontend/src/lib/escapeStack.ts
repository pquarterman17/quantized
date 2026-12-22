// The app's one ordered Escape registry. THE INVARIANT: the innermost open
// surface claims Escape, one Escape performs ONE action, and the next Escape
// goes to the surface below it.
//
// WHY IT EXISTS (P3.3 round 3, review findings 1+2). The P3.3 pass gave the
// workshop host (`ToolWindow`) its first keyboard dismissal and shielded it
// with `stopPropagation()`. Round 2 removed that shield — rightly, because it
// also killed every window-bubble Escape consumer in the app — and by doing so
// handed the key to two PRE-EXISTING listeners that `preventDefault()` on
// every Escape they see: `LibraryWorkspace` (Tiles) and
// `QuickFigureBuilderWorkspace`. Measured in real Chromium: with Tiles open
// and a workshop focused, Escape closed the WORKSPACE and left the workshop
// open — and the second Escape did nothing at all, because closing the
// workspace pulled focus out of the panel. The workshop became
// keyboard-undismissable, which is the exact feature the pass exists to add.
//
// Listener phase cannot express "innermost first". These surfaces are
// independent components with no common ancestor, they open in any order, and
// the one that should win is the one nearest the user — not the one that
// registered first. So they stop listening individually and register here.
//
// ROUND 4 (review of round 3, findings 2+3). Round 3 moved only ONE of
// `useGlobalShortcuts`' three Escape tiers in here; the other two kept
// claiming the key inline, ahead of every registered surface, so the invariant
// above was false as written. Measured: with Tiles open over a COMMITTED
// quick-fit ROI, Escape destroyed the ROI and left Tiles open. Every remaining
// consumer now has a layer — the live-gesture cancel, the Stage's four
// deselect listeners, the two Shell menus — so "innermost claims it, exactly
// once" is a property of one ordered walk instead of of listener phase.
//
// THE ONE DOCUMENTED EXCEPTION. `SymbolPalette` claims by `preventDefault()`
// before this dispatcher runs, and is correct there: a popover opened FROM a
// text field has to keep owning Escape while focus is still IN that field.
// `isEditingTarget` below deliberately gives that state to the field, so the
// palette cannot be expressed as a surface here. It is conditional on its own
// surface being present, so it cannot swallow an Escape that nothing wanted.
// (`usePeakWizard`'s marker-edit pause was the second exception until residual
// R11 closed: its window-bubble claim ignored focus and out-ranked an open
// menu. It is now a `window` surface scoped to its own frame plus a
// `selection` surface for focus outside every window — usePeakCandidates.ts.)
//
// HOW IT DISPATCHES. One listener, on `window` in the BUBBLE phase, i.e. the
// very last stop on the propagation path. Everything that already owns Escape
// by stopping propagation keeps owning it, with no special case here: an open
// `ContextMenu` (document bubble), the `CommandPalette` (React synthetic), the
// `WhatIsThis` mode (window capture), a recipe row mid-rename. If the event
// reaches this listener at all, nothing upstream claimed it. (The ten backdrop
// dialogs used to be in that list; round 9 moved them INTO the walk — see
// below.)
//
// The walk is then deferred ONE MACROTASK and re-reads `defaultPrevented`,
// which is a live property of the event. That is round 2's finding-2 fix, kept
// verbatim: a consumer that claims the key with `preventDefault()` wins over
// the whole stack whatever order it registered in — pre-R11, `usePeakWizard`
// registered its listener when the wizard reached step ②, long after the
// hosting window mounted, so registration order could never have fixed it.
// (`SymbolPalette` is the claimant that still relies on this.) A microtask would
// not do: the spec runs a microtask checkpoint between listeners, so it can
// land mid-dispatch. That deferred re-read is now the ONLY `defaultPrevented`
// gate (review NIT 10): the synchronous copy could fire only for a
// document-bubble claimant, which the re-read catches too — along with every
// claim that lands after the keydown, which the synchronous copy could not see.
//
// ORDER. Layer first, then registration order within a layer. That second key
// is genuinely OPEN order, not push order: `useEscapeSurface` registers once
// per MOUNT and reads the handler through a ref, so a new callback identity —
// or a re-render — cannot reshuffle the stack. (This is the latent defect
// NIT 6 names in `useDialogFocus`'s trap stack, fixed there the same way.)
//
// ROUND 5. WHEN the ladder is resolved, not just in what order. Round 4 chose
// the acting surface inside the deferred walk, one macrotask after the key was
// pressed, so a surface could lose its claim in the gap and the key fell
// THROUGH it to a lower layer — one keystroke, two actions, the class rounds
// 2–4 kept re-creating. Measured in Chromium on `region-tool-escape`
// (deviceScaleFactor 1.25 and 2.0, ~1 run in 2): Escape at t=1628.9 ms with a
// live Integrate drag, the queued `mouseup` dispatched at t=1632.3 ms —
// Chromium runs a pending input task ahead of a 0 ms timer — and the walk only
// at t=1657.3 ms, 25 ms late. By then `uplotRegionTools`' own `mouseup` had
// torn the drag down and COMMITTED a region, so the `gesture` surface declined
// and the walk ran on to the `app` tier, which disarmed the tool. The user
// pressed Escape and got a committed result plus a disarmed tool.
//
// So the CLAIM is resolved when the key is pressed; only the ACTION waits:
//  - `onKeyDown` snapshots the ordered stack, and the walk runs that snapshot
//    rather than re-reading `stack`. If the surface that was the CLAIMANT at
//    the moment of the keystroke — the snapshot's first entry, the one certain
//    to be offered the key — is gone by the walk, the walk STOPS instead of
//    handing its key down the ladder (`liveAtWalk` below). ROUND 6 narrowed
//    that to the claimant alone: an entry further down the snapshot was never
//    in the running for this keystroke (the walk only reaches it because
//    everything above declined), so its death is skipped and the surface below
//    it still acts, as it did before round 5. Dying DURING the walk likewise
//    only skips that entry — round 4's finding-4 rule, which exists for a
//    handler that closes a surface beneath it, and is a different moment in
//    time. All three stay separately pinned.
//  - the `gesture` layer cannot be deferred at all, because waiting is what
//    destroys it: see `RESOLVES_AT_KEYDOWN`.
//
// ROUND 9 (BUG-018). The ten backdrop dialogs used to sit OUTSIDE this walk,
// each on its own `window` capture listener with `stopPropagation()`. That
// does not stop a same-node, same-phase sibling, so two open dialogs both ran
// on one keystroke: `Ctrl+,` then `?` then ONE Escape took `[role="dialog"]`
// from 2 to 0, and over a pending `ConfirmDialog` the same key silently
// resolved the confirmation `false`. Dialog-over-dialog is the ONE case this
// ordering apparatus exists to settle, so they join it — see the `modal`
// layer below for why they could not simply be `window`-layer surfaces.

import { useContext, useEffect, useRef } from "react";

import { isEditingTarget } from "./editingTarget";
import { focusedDoc } from "./focusedDoc";
import { listen, ownerWin } from "./ownDocument";
import { SurfaceDoc } from "./surfaceDoc";
import { useApp } from "../store/useApp";

/** Which tier a surface sits in, outermost first.
 *
 *  `app` — the whole-app fallbacks that only get the key when nothing else
 *  wanted it (`useGlobalShortcuts`' revert-the-armed-plot-tool).
 *  `selection` — a live selection or an armed-but-idle gadget ON the Stage: a
 *  selected shape/annotation, an active draw mode, a worksheet column
 *  selection, a committed quick-fit ROI. Below any open surface (round 4,
 *  review finding 3: an idle gadget behind a focused window is not innermost)
 *  and above the app fallbacks, because clearing a selection is a smaller
 *  undo than disarming the tool that made it.
 *  `workspace` — a full-Stage workspace (Tiles, the Quick Figure Builder).
 *  `window` — a floating `ToolWindow`, in front of the workspace behind it.
 *  `gesture` — a drag that is happening RIGHT NOW. Genuinely the innermost
 *  thing on screen: the user's hand is on it, and cancelling it must beat
 *  every surface, including the window focus happens to be in. It is also the
 *  one layer whose claim cannot survive the deferral, so it is resolved
 *  synchronously — see `RESOLVES_AT_KEYDOWN`.
 *  `menu` — an open menu owns Escape (GUI_INTERACTION #9).
 *  `modal` — a true backdrop modal: a surface that blocks the pointer over the
 *  whole app. Top of the ladder, the only layer that suspends this
 *  dispatcher's three "this key is not ours" early returns, and — with
 *  `gesture` — one of the two resolved synchronously at keydown. See
 *  `TRAPS_ESCAPE` for exactly what it does and does not guarantee. The ten
 *  backdrop dialogs under `components/overlays` are the members. */
export type EscapeLayer = "app" | "selection" | "workspace" | "window" | "gesture" | "menu" | "modal";

/** Return `true` to CLAIM the keystroke and stop the walk; `false` to decline
 *  and let the surface below have it. A `ToolWindow` declines when focus is
 *  not inside its own frame, which is how several open windows stay sane. */
export type EscapeHandler = (event: KeyboardEvent) => boolean;

const LAYER_RANK: Record<EscapeLayer, number> = {
  app: 0,
  selection: 1,
  workspace: 2,
  window: 3,
  gesture: 4,
  menu: 5,
  modal: 6,
};

/** The top layer: a true backdrop modal (round 9, BUG-018).
 *
 *  WHAT IT GUARANTEES, precisely (round 9 review — the first cut of this
 *  header said "by definition, TRAPS Escape", which is more than the code can
 *  deliver):
 *   - it outranks every other surface in this registry, and nothing below a
 *     modal is offered the key — whether the modal claims it or DELIBERATELY
 *     declines it. A modal whose handler THROWS is the one exception: that is
 *     a bug, not a decline, and it lets the key fall through to the layers
 *     below rather than making Escape dead app-wide (round 9 review);
 *   - its claim is resolved SYNCHRONOUSLY at keydown and marks the event with
 *     `preventDefault()`, so any listener that honours `defaultPrevented` and
 *     runs after this dispatcher stands down. (`usePeakWizard`'s marker-edit
 *     pause was the one in the tree; since R11 it is a surface here instead.)
 *  WHAT IT DOES NOT:
 *   - it cannot stop a listener that ignores `defaultPrevented`, and it cannot
 *     stop one that claims BEFORE this dispatcher runs — a window-capture or
 *     document-bubble claimant (how `SymbolPalette` claims, and how the
 *     `WhatIsThis` mode still owns Escape outright) is already visible in
 *     `defaultPrevented` here and correctly wins;
 *   - ordering among same-node, same-phase window-bubble listeners is
 *     registration order, so this only beats consumers registered after the
 *     dispatcher's own listener. In the real app that listener is attached at
 *     App mount, by `useGlobalShortcuts`' unconditional `gesture`/`app`
 *     surfaces, long before any of them.
 *
 *  Both halves are pinned: "stops a LATE window-bubble consumer from killing a
 *  MODAL's claim" (this module's tests) and "a window-bubble claimant behind
 *  the dialog cannot swallow the dialog's Escape" (`stackedDialogEscape`).
 *
 *  A modal blocks every surface behind it, so the three early returns in
 *  `onKeyDown` — "the key belongs to the text field", "the command palette
 *  owns it", "an open menu owns it" — are exactly wrong while one is the
 *  claimant, and four of the ten backdrop dialogs land focus on an `<input>`
 *  or `<select>` BY DESIGN (Help's search box, Separate's and Combine's Name
 *  field, Split's Column select). Measured on the reverted first attempt,
 *  which put them on the `window` layer: Escape from those landing spots did
 *  nothing at all.
 *
 *  The bypass is keyed on THE CLAIMANT resolving to a modal, not on "a modal
 *  is registered anywhere". The two coincide while `modal` is the top rank,
 *  but the claimant form is the narrower statement of the same rule: it can
 *  only ever suspend a guard for a keystroke a modal is actually going to be
 *  offered, and it stays correct if a layer is ever added above this one.
 *
 *  The bypass is paired with the rule above — nothing below a modal is
 *  offered the key — so a modal that DELIBERATELY DECLINES cannot hand a text
 *  field's Escape down to a workspace or the app fallbacks, which are the
 *  surfaces the bypassed guards existed to protect. A modal whose handler
 *  THROWS is not a decline and does not trap: see `Offered`.
 *
 *  ROUND 9 REVIEW. This layer was first built on the DEFERRED walk, and that
 *  was a measured behavioural regression against the per-dialog
 *  window-capture `stopPropagation()` it replaced: a window-BUBBLE listener
 *  that claims with `preventDefault()` fired during the same dispatch, and
 *  `walk`'s own `defaultPrevented` re-read then aborted the modal's action.
 *  Measured with Preferences open and a listener of `usePeakWizard`'s shape:
 *  the pause fired and the dialog stayed open — Escape dead for the dialog.
 *  Resolving at keydown and marking the key is rounds 5–6's fix for the
 *  `gesture` layer, applied to the same class of problem. */
const TRAPS_ESCAPE: EscapeLayer = "modal";

/** The NON-MODAL layer whose handler runs SYNCHRONOUSLY, in the keydown
 *  listener, instead of in the deferred walk (round 5). `TRAPS_ESCAPE` above
 *  is the other one, for a different reason and since round 9; `onKeyDown`
 *  picks between them, never both at once.
 *
 *  A live drag is not merely stale by walk time — it is GONE, and it took its
 *  result with it. Measured: the queued `mouseup` beat the 0 ms timer by 25 ms,
 *  the plugin's own release handler committed a region and cleared the
 *  canceller, and the walk then found nothing to cancel. Cancelling a drag
 *  means removing the listeners that would commit it, so it has to happen
 *  before the browser can deliver that release: there is no "resolve now, act
 *  later" for this layer.
 *
 *  Acting here means this layer does not see a `preventDefault()` that lands
 *  after the dispatcher — which costs nothing, because only `menu` and
 *  `modal` outrank it (and an open modal suspends this path entirely, exactly
 *  as an open menu does): nothing below it may outrank it, and a claim that
 *  arrived BEFORE the dispatcher (window-capture, document-bubble — how
 *  `SymbolPalette` claims) is already visible in `defaultPrevented` and still
 *  wins. A `menu` or `modal` open above a drag suspends the synchronous path
 *  entirely (see `onKeyDown` — the scan stops at the first entry that is not
 *  this layer, and both of those sort above it), so "an open menu owns
 *  Escape" is unchanged and a modal traps it.
 *
 *  A claim here CLAIMS THE EVENT too — `onKeyDown` calls `preventDefault()`
 *  (round 6, finding 1). The deferred walk does NOT mark a claimed keystroke,
 *  and round 9's review measured what that costs a layer that needs the mark:
 *  see `TRAPS_ESCAPE`. This path returns while the event is still
 *  propagating, so without the mark a window-bubble consumer registered after
 *  the dispatcher acted on the SAME key. */
const RESOLVES_AT_KEYDOWN: EscapeLayer = "gesture";

/** `doc` is the document the surface stands in: an Escape pressed in a document walks only that document's surfaces. */
type Entry = { layer: EscapeLayer; seq: number; handler: EscapeHandler; doc: Document };

const stack: Entry[] = [];
let nextSeq = 0;
/** One pending walk at a time (review finding 3). The previous shape was a
 *  single timer ref that each keydown OVERWROTE without clearing, so two
 *  Escapes armed two closes and a held Escape armed twelve. */
let pending: number | null = null;
/** The ordered stack AS IT STOOD when the pending keystroke was pressed
 *  (round 5). The walk runs this, not a fresh read of `stack`, so nothing that
 *  happens in the gap can change which surfaces are in the running. */
let pendingOrder: Entry[] = [];

/** The stack innermost-first: the order Escape is offered in. */
function orderInnermostFirst(doc: Document): Entry[] {
  return stack.filter((e) => e.doc === doc).sort(
    (a, b) => LAYER_RANK[b.layer] - LAYER_RANK[a.layer] || b.seq - a.seq,
  );
}

/** What one surface did with the keystroke.
 *
 *  `threw` is deliberately NOT folded into `declined` (round 9 review,
 *  finding 1). The two are the same thing everywhere except under a modal,
 *  where they have to differ: a modal's decline TRAPS the key, and a throw is
 *  a bug — folding them together meant one broken dialog made Escape dead for
 *  the whole app for as long as it stayed mounted, which is the exact defect
 *  review NIT 5 introduced this catch to prevent. */
type Offered = "claimed" | "declined" | "threw";

/** Run one surface's handler.
 *
 *  A handler that throws must not eat the key for everything beneath it
 *  (review NIT 5): without this catch, the exception escaped the `setTimeout`
 *  outside any React error boundary and the walk stopped dead. In the walk a
 *  throw is treated exactly like a decline and the surface below still gets
 *  its turn. Under a modal it is NOT (round 9 review, finding 1): a deliberate
 *  decline traps the key — that is what a modal is for — but a throw lifts the
 *  trap and lets the layers below have it. See `onKeyDown`. */
function offer(entry: Entry, event: KeyboardEvent): Offered {
  try {
    return entry.handler(event) ? "claimed" : "declined";
  } catch (error) {
    console.error("escapeStack: a surface handler threw; continuing the walk", error);
    return "threw";
  }
}

function walk(event: KeyboardEvent): void {
  const ordered = pendingOrder;
  pending = null;
  pendingOrder = [];
  if (event.defaultPrevented) return; // a consumer claimed it during the dispatch
  // Which of the snapshot's surfaces made it to the walk. Read ONCE, here, so
  // the two ways an entry can go stale stay distinguishable below.
  const liveAtWalk = new Set(stack);
  for (const entry of ordered) {
    if (!liveAtWalk.has(entry)) {
      // Gone between the keydown and this walk (round 5). Only the surface
      // that was the CLAIMANT at keydown — `ordered[0]`, the one entry certain
      // to be offered the key — may swallow it by dying: whatever removed it
      // in the gap took the keystroke with it, and handing the key to a LOWER
      // layer now would perform an action the user aimed at something else.
      if (entry === ordered[0]) return;
      // Any entry FURTHER DOWN was never the claimant (round 6, finding 2).
      // The walk only reaches it because everything above it declined, and it
      // is not offered the key either — so stopping here would let a surface
      // that was never in the running swallow the keystroke, and the surface
      // BELOW it (which round 4 gave the key to) would never act. Skip it.
      continue;
    }
    // Gone DURING this walk: a handler above closed a surface below it
    // (round 4, finding 4). Skip the dead entry and carry on — the walk that
    // is already running is what removed it.
    if (!stack.includes(entry)) continue;
    // A throw is a decline here, as it has been since review NIT 5 — the walk
    // has no trap to lift, so the surface below simply gets its turn.
    if (offer(entry, event) === "claimed") return;
  }
}

function onKeyDown(event: KeyboardEvent, doc: Document): void {
  if (event.key !== "Escape") return;
  // An auto-repeating Escape is ONE intent, not one per repeat frame. Measured
  // on the round-2 tree: holding the key for a second called a workshop's
  // `onClose` twelve times, eleven of them after the panel had unmounted.
  // `ConfirmDialog` has had this guard from the start and documents why.
  if (event.repeat) return;
  const ordered = orderInnermostFirst(doc);
  if (ordered.length === 0) return;
  // A modal TRAPS Escape (round 9, BUG-018). Resolved from the CLAIMANT — the
  // one entry certain to be offered this key — rather than from "is a modal
  // registered": see `TRAPS_ESCAPE` for why, and for why the walk below is
  // then restricted to modal entries rather than merely starting at one.
  const trapped = ordered[0].layer === TRAPS_ESCAPE;
  if (!trapped) {
    // Escape inside a text field is the FIELD's, not a surface's — closing a
    // panel out from under someone mid-type discards what they were entering.
    if (isEditingTarget(event.target)) return;
    // The command palette owns its own Escape even if focus has drifted off
    // its input. Evaluated HERE, synchronously, not in the deferred walk: the
    // palette closes itself on the same keystroke, so by walk time the flag
    // would already read false.
    if (useApp.getState().cmdkOpen) return;
    // Belt and braces for GUI_INTERACTION #9 ("an open menu OWNS Escape").
    // `ContextMenu` stops propagation on document-bubble, so this listener is
    // normally not even reached; the check keeps the promise true for any menu
    // that forgets to. The Shell's own menus are `menu`-layer surfaces instead.
    if (doc.querySelector(".qzk-ctx")) return;
  }
  // Resolve the layers that cannot wait, NOW, inside the keydown listener.
  // Only surfaces ABOVE the first non-synchronous one can be offered the key
  // here: a `menu` outranks a drag, and asking a menu synchronously would
  // defeat the deferral that a documented `preventDefault()` claimant
  // relies on. So the scan stops at the first entry that does not resolve here,
  // and everything from there down goes to the walk.
  //
  // Which layers those are depends on whether a modal is the claimant. With
  // one, ONLY modal entries may be offered at all — that is the trap, and it
  // is why the scan cannot simply test both layers at once: a modal that
  // declined would otherwise let a live `gesture` beneath it act on a key the
  // modal was asked about first.
  const resolvesNow = (layer: EscapeLayer): boolean =>
    trapped ? layer === TRAPS_ESCAPE : layer === RESOLVES_AT_KEYDOWN;
  let rest = 0;
  // Set only under a modal, and only by an EXCEPTION — never by a deliberate
  // decline. It lifts the trap below (round 9 review, finding 1).
  let modalThrew = false;
  if (!event.defaultPrevented) {
    while (rest < ordered.length && resolvesNow(ordered[rest].layer)) {
      const entry = ordered[rest];
      rest++;
      const outcome = offer(entry, event);
      if (outcome === "threw") {
        modalThrew = trapped;
        continue;
      }
      if (outcome === "declined") continue; // nothing live: the layer declines
      // Claimed and already acted on. Mark the KEYSTROKE as taken, exactly as
      // the deferred walk's claim path does by re-reading `defaultPrevented`
      // (round 6, finding 1). Returning without this left the key un-marked
      // for the rest of the propagation path, so a window-bubble consumer
      // registered after the dispatcher — `usePeakWizard`'s marker-edit pause
      // was the one in the tree until R11 — still acted on it: measured, one
      // Escape with a live drag and the Peak analyzer at step ② cancelled the drag AND
      // paused the marker edit. Two actions, one key.
      event.preventDefault();
      // Nothing below may run for this key, and a walk armed by an earlier
      // keystroke in this same tick is void.
      if (pending !== null) {
        clearTimeout(pending);
        pending = null;
        pendingOrder = [];
      }
      return;
    }
  }
  // Every modal DELIBERATELY declined (or something upstream had already
  // claimed the key). Nothing BELOW a modal may act on this keystroke, so no
  // walk is armed. A modal that THREW does not get here — a bug in one dialog
  // must not make Escape dead app-wide, so `modalThrew` lets the key fall
  // through to `ordered.slice(rest)`, which is everything below the modals
  // (round 9 review, finding 1).
  if (trapped && !modalThrew) {
    // …and a walk armed by an EARLIER keystroke in this same macrotask is void
    // (round 9 review, finding 2 — a regression this return introduced against
    // the version that fell through to the `clearTimeout` below). Left armed,
    // it fired one macrotask later and handed THIS key to a surface beneath
    // the modal: exactly the leak the rule above exists to prevent.
    if (pending !== null) {
      clearTimeout(pending);
      pending = null;
      pendingOrder = [];
    }
    return;
  }

  const snapshot = ordered.slice(rest);
  if (snapshot.length === 0) return;

  if (pending !== null) clearTimeout(pending);
  pendingOrder = snapshot;
  pending = window.setTimeout(walk, 0, event);
}

/** One keydown listener per document that has a surface registered. */
const listeners = new Map<Document, { count: number; off: () => void }>();

/** Register a surface. Returns the unregister function (an effect cleanup).
 *  The surface stands in `doc`, by default the document focused when it opens
 *  (`lib/focusedDoc`): one Escape stack per document, so an Escape pressed in a
 *  window of its own never reaches a surface of another. */
export function pushEscapeSurface(layer: EscapeLayer, handler: EscapeHandler, doc: Document = focusedDoc()): () => void {
  const entry: Entry = { layer, seq: nextSeq++, handler, doc };
  stack.push(entry);
  const held = listeners.get(doc) ?? { count: 0, off: listen(ownerWin(doc), "keydown", (e) => onKeyDown(e, doc)) };
  held.count++;
  listeners.set(doc, held);
  return () => {
    const at = stack.indexOf(entry);
    if (at === -1) return;
    stack.splice(at, 1);
    if (--held.count === 0) {
      held.off();
      listeners.delete(doc);
    }
    if (stack.length === 0 && pending !== null) {
      clearTimeout(pending);
      pending = null;
      pendingOrder = [];
    }
  };
}

/** Hook form. Registers once per mount while `enabled`, and always calls the
 *  LATEST `handler` — so a surface may close over fresh props without losing
 *  its place in the order. */
export function useEscapeSurface(layer: EscapeLayer, handler: EscapeHandler, enabled = true, standsIn?: Document): void {
  const latest = useRef(handler);
  // Inside a tool that is out in a window of its own: that window's document, and a new registration when it moves.
  const inherited = useContext(SurfaceDoc);
  const doc = standsIn ?? inherited ?? undefined;
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!enabled) return;
    return pushEscapeSurface(layer, (event) => latest.current(event), doc);
  }, [layer, enabled, doc]);
}

/** A document is about to be dropped (its window is closing): offer every surface standing in it an Escape, innermost
 *  first, so each takes its own cancel path (a confirm resolves false, a dialog closes), then forget what is left.
 *  Nothing below a surface that declines is skipped: the point is that none stays registered for a dead document. */
export function releaseDocumentSurfaces(doc: Document): void {
  const mine = orderInnermostFirst(doc);
  const event = new (ownerWin(doc) as Window & typeof globalThis).KeyboardEvent("keydown", { key: "Escape", bubbles: true });
  for (const entry of mine) offer(entry, event);
  for (const entry of mine) {
    const at = stack.indexOf(entry);
    if (at !== -1) stack.splice(at, 1);
  }
  const held = listeners.get(doc);
  if (held) {
    held.off();
    listeners.delete(doc);
  }
}
