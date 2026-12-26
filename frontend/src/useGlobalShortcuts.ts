// Global keyboard shortcuts (Cmd/Ctrl + key), plus Delete to remove datasets
// and the single-key tool / nav layer — extracted verbatim from App.tsx
// (MAIN_PLAN #1, component-ceiling ratchet). Mounted once from App; the
// shortcut glyphs shown in menus/dialogs live in lib/shortcuts and must stay
// in sync with the handlers here.

import { useEffect } from "react";

import { listenForAppShortcuts } from "./lib/appShortcuts";
import { accessMenuBar, MENUBAR_MNEMONICS } from "./lib/menubarAccess";
import { cancelActiveGesture } from "./lib/gestureCancel";
import { useEscapeSurface } from "./lib/escapeStack";
import { isEditingTarget, isForeignControl } from "./lib/editingTarget";
import { claimChord } from "./lib/chords";
import { onLoadFailure, runLazy } from "./lib/runLazy";
import { buildFileCommands } from "./commands/fileCommands";
import { handleRepeatKey } from "./lib/repeatKeys";
import { toolForKey } from "./lib/plotToolKeys";
import { loadInteractionPrefs } from "./store/prefs";
import { toggleInspector } from "./store/inspectorToggle";
import { useApp } from "./store/useApp";
import { isDeleteKey } from "./lib/deleteKey";
import { listenEachWindow } from "./lib/focusedDoc";

/** Focus is in a tool window (`ToolWindow`'s `data-tool-window` frame): a
 *  non-modal dialog whose own controls own the plain keys, so Delete, the tool
 *  letters and the arrows must not reach the app behind it. Modifier
 *  shortcuts, `?` and Escape are unaffected. */
function inToolWindow(t: EventTarget | null): boolean {
  return t instanceof Element && t.closest("[data-tool-window]") !== null;
}

type AppState = ReturnType<typeof useApp.getState>;

/** Reset the plot view to automatic limits; false when there was nothing to reset. */
function rescale(s: AppState): boolean {
  if (!s.xLim && !s.yLim && !s.y2Lim) return false;
  s.recordView({ xLim: s.xLim, yLim: s.yLim, y2Lim: s.y2Lim }, { xLim: null, yLim: null, y2Lim: null });
  return true;
}

/** Origin habits that open a lazy feature (Ctrl+J / F2): bodies in lib/originKeys.ts. */
const originKey = (k: string) => void runLazy("Loading…", () => import("./lib/originKeys")).then((m) => m.originKey(k), onLoadFailure);

/** Open and Import raise a file picker, which a browser only allows in the key press itself: those two run
 *  now, from the eager File commands; every other chord loads its command (store/chordRun). */
function runChord(id: string): void {
  if (id === "import" || id === "open-workspace") buildFileCommands(useApp.getState).find((c) => c.id === id)?.run();
  else void runLazy("Loading…", () => import("./store/chordRun")).then((m) => m.runChord(id), onLoadFailure);
}

/** F / Y / P launch through the Analyze command (availability, recents), as the menu and palette do. */
const analyzeKey = (id: string) => void runLazy("Loading…", () => import("./store/analysisShortcut")).then((m) => m.launchAnalysis(id), onLoadFailure);

export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+Backspace repeats, Ctrl+Shift+Backspace reopens: claimed before the Delete / Backspace branch below.
      if (handleRepeatKey(e)) return;
      // Delete / Backspace removes the Library's selection, or the object / cells
      // selected on a graph or worksheet (lib/deleteSelection `deleteByKey` decides
      // by where focus is; from <body> it removes nothing) — but never while the
      // user is typing in a field (rename, tag, filter, formula, dialog input),
      // and never when a closer handler already consumed the keystroke.
      //
      // `defaultPrevented` is load-bearing, not defensive. This is a WINDOW
      // listener, so it fires on the way out of every element handler; React
      // attaches its own at the root container, which is still inside window.
      // `preventDefault()` does not stop propagation, so a component that
      // deletes its OWN focused object — the map's ROI box and cut ruler, the
      // worksheet's selected block, a Figure Page slot, all four of which
      // preventDefault — used to have that same keystroke continue on to here
      // and silently remove the DATASET as well. Reported from a real session:
      // "trouble hitting delete of the box and I ended up deleting the
      // dataset". With `confirmRemove` defaulting to false there was no prompt
      // to catch it, and `mapRoi` is excluded from undo, so nothing to undo
      // either. Any future component that handles Delete for its own selection
      // gets this protection by calling preventDefault(), which it must do
      // anyway to stop the browser's Back navigation on Backspace.
      if (isDeleteKey(e) && !e.defaultPrevented && !isEditingTarget(e.target)) {
        if (inToolWindow(e.target)) return;
        if (useApp.getState().datasets.length === 0) return;
        e.preventDefault();
        // lib/deleteSelection resolves WHAT is deleted (a selected plot object, else the Library's datasets),
        // the same resolver Edit > Delete runs; the confirm/remove flow stays lib/datasetRemoval's.
        originKey(isForeignControl(e.target) ? "delete-foreign" : "delete");
        return;
      }
      // Esc is not handled in this listener at all any more (P3.3 round 4).
      // All three of its tiers — cancel the live drag, clear the idle-armed
      // quick-fit gadget, revert the armed tool to Pointer — are surfaces on
      // the shared ordered registry at the bottom of this file, so that
      // "the innermost open surface claims Escape" is one walk rather than a
      // race between listener phases. Round 3 moved only the third tier and
      // left the other two claiming inline with `preventDefault()`, ahead of
      // every registered surface; measured consequence, with Tiles open over a
      // committed ROI: Escape destroyed the ROI and left Tiles open.
      // Returning here keeps Escape out of the single-key tool branch below.
      if (e.key === "Escape") return;
      // "?" (Shift+/ on US layouts) opens the keyboard-shortcuts sheet.
      if (e.key === "?" && !isEditingTarget(e.target)) {
        e.preventDefault();
        useApp.getState().setShortcutsOpen(true);
        return;
      }
      // Alt+letter opens that menu, F10 focuses the bar (UX menus N13; provisional, owner to confirm). Works from
      // a field too (Alt+letter types nothing); modal dialogs are already gated out by listenForAppShortcuts.
      if (e.key === "F10" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        accessMenuBar();
        return;
      }
      if (e.altKey && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.repeat) {
        const label = MENUBAR_MNEMONICS[e.key.toLowerCase()];
        if (label) {
          e.preventDefault();
          accessMenuBar(label);
          return;
        }
      }
      if (e.altKey && !e.metaKey && !e.ctrlKey && !isEditingTarget(e.target)) {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          const s = useApp.getState();
          if (e.key === "ArrowLeft") s.backView();
          else s.forwardView();
          return;
        }
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          // Browse graph (item 22): Alt+Up / Alt+Down step the column, Alt+Shift the sheet.
          e.preventDefault();
          originKey(`browse-${e.shiftKey ? "sheet" : "column"}-${e.key === "ArrowDown" ? 1 : -1}`);
          return;
        }
      }
      // Single-key tool / nav shortcuts (design interaction layer) — only with no
      // modifier held and not while typing in a field. `!e.defaultPrevented`
      // extends the Delete branch's documented protocol (above) to this
      // branch too (PR #139 review): LibraryTree's roving focus preventDefaults
      // the arrows it handles, and without this gate the SAME keystroke also
      // stepped the global prev/next-dataset navigation — two handlers, one
      // key press.
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.defaultPrevented && !isEditingTarget(e.target)) {
        if (inToolWindow(e.target)) return;
        const s = useApp.getState();
        switch (e.key) {
          case "a":
          case "A": // autoscale / reset the plot view
            if (rescale(s)) e.preventDefault();
            return;
          case "F2": // rename the selected (else active) dataset; Shift+F2 is the worksheet header editor, Alt+Shift+F2 the cell note editor (both handled by the grid, and Alt never reaches this branch)
            if (e.shiftKey) return;
            e.preventDefault();
            originKey("f2");
            return;
          case "f":
          case "F": // curve-fit workshop
            e.preventDefault();
            analyzeKey("curvefit");
            return;
          case "y":
          case "Y": // hysteresis workshop
            e.preventDefault();
            analyzeKey("hysteresis");
            return;
          case "ArrowUp":
          case "ArrowDown": {
            // Previous / next dataset (wraps); plain click semantics — routes
            // through `activateFromLibrary` (WORKSHEET_PLAN item 15), same as
            // a Library row click, so stepping onto an Origin book opens its
            // Worksheet rather than rebinding the plot. Steps from whatever's
            // currently browsed (`worksheetId ?? activeId`), not just the
            // plotted dataset, so repeated arrow presses walk the list in
            // order even while a worksheet-intent override is in play.
            if (s.datasets.length < 2) return;
            e.preventDefault();
            const n = s.datasets.length;
            const cur = s.datasets.findIndex((d) => d.id === (s.worksheetId ?? s.activeId));
            const base = cur < 0 ? 0 : cur;
            const delta = e.key === "ArrowDown" ? 1 : -1;
            s.activateFromLibrary(s.datasets[(((base + delta) % n) + n) % n].id);
            return;
          }
          case "p":
          case "P": // pick peak → the Peaks workshop
            e.preventDefault();
            analyzeKey("peaks");
            return;
        }
        // H/Z/D/M/I/W select a plot tool.
        const t = toolForKey(e.key);
        if (t) {
          e.preventDefault();
          s.setPlotTool(t);
          return;
        }
      }
      const chord = claimChord(e); // lib/chords: F1, Ctrl+O / I / E / D / A / F …
      if (chord) return runChord(chord);
      if (!(e.metaKey || e.ctrlKey)) return;
      // Ctrl/Cmd+Alt+B: the Inspector's twin of Ctrl+B (the Library). By `code`: Option+B types another letter on a Mac.
      if (e.altKey && !e.shiftKey && e.code === "KeyB") {
        if (!isEditingTarget(e.target)) {
          e.preventDefault();
          toggleInspector();
        }
        return;
      }
      const s = useApp.getState();
      switch (e.key.toLowerCase()) {
        case "k":
          e.preventDefault();
          s.setCmdk(true);
          break;
        case "v":
          // Only claim ⌘/Ctrl+V as "paste a dataset" when the user isn't typing
          // into a field (rename, tag, formula, dialog input) — those keep the
          // browser's native paste. Command palette / Edit menu always work.
          // Nor when a closer handler consumed it: the worksheet's cell paste
          // (worksheet audit #4) — `defaultPrevented`, as for Delete above.
          if (!isEditingTarget(e.target) && !e.defaultPrevented) {
            e.preventDefault();
            void s.pasteDataFromClipboard();
          }
          break;
        case "[":
        case "b": // ⌘B toggles the Library too (WORKSPACE_LAYOUT_PLAN D13); a text field keeps its own
          if (e.key === "[" || !(e.shiftKey || isEditingTarget(e.target))) {
            e.preventDefault();
            s.toggleLeft();
          }
          break;
        case "]":
          e.preventDefault();
          toggleInspector(); // floats a docked analysis window (UX-F)
          break;
        case "l":
          // ⌘⇧L toggles the theme (plain ⌘L is the browser address bar).
          if (e.shiftKey) {
            e.preventDefault();
            s.setTheme(s.theme === "dark" ? "light" : "dark");
          }
          break;
        case ",":
          e.preventDefault();
          s.setPrefsOpen(true);
          break;
        case "s":
          // P1.2 box 1: Ctrl/Cmd+S — write to the known project path (desktop) or
          // the Save As file handle (Chromium) with no dialog; Save As / a download
          // otherwise. ⇧ = Save As, always prompting (Origin's Ctrl+Shift+S).
          e.preventDefault();
          if (!e.repeat) void (e.shiftKey ? s.saveWorkspaceToFile() : s.saveWorkspace());
          break;
        // Origin habits (audit-6 lane O). Typing in a field keeps the native keys.
        // Ctrl+R's reload block is the capture listener below (it must work under
        // modals too); Ctrl+Shift+R (hard reload) is left alone. Ctrl+Q lives in
        // the worksheet.
        case "r":
          if (!e.shiftKey && !isEditingTarget(e.target) && !(e.target as Element).closest?.("[role=grid]")) rescale(s); // not from a worksheet grid (the plot may be hidden)
          break;
        case "j":
          if (e.shiftKey || isEditingTarget(e.target)) break;
          e.preventDefault();
          originKey(e.key.toLowerCase());
          break;
      }
    };
    // R15: through the modal gate. While a dialog is open only `?` and
    // Ctrl/Cmd+, (which open a dialog ON TOP) reach `onKey` at all.
    // Ctrl/Cmd+R must never reload the tab and lose the session: under a modal, in a field
    // that stops key propagation, with Caps Lock or a non-Latin layout (`code`, not `key`).
    // Capture phase and outside the modal gate on purpose; the rescale itself stays gated.
    const noReload = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === "KeyR") e.preventDefault();
    };
    const offReload = listenEachWindow("keydown", noReload, true);
    const off = listenForAppShortcuts(onKey);
    return () => {
      off();
      offReload();
    };
  }, []);

  // ── The three plot-tool tiers of the Escape ladder (GUI_INTERACTION #9) ──
  // All three are registry surfaces as of round 4. Each DECLINES when it has
  // nothing to do, so an Escape nothing wanted still falls all the way
  // through. The editing-target / command-palette / open-menu guards live in
  // the dispatcher, one copy for the whole app.

  // TOP of the whole ladder: a drag that is happening right now. The user's
  // hand is on it, so it outranks every surface — including the window focus
  // happens to be sitting in. `cancelActiveGesture()` tears the drag's
  // listeners down and discards it WITHOUT committing, and the tool stays
  // armed for an immediate retry; it returns false when nothing is mid-drag,
  // which is exactly the decline this layer needs.
  //
  // Round 5: the registry runs THIS layer synchronously, inside the keydown
  // listener, because a drag does not survive the walk's macrotask — the
  // browser delivers the queued `mouseup` first, the plugin commits, and the
  // cancel arrives to find nothing left (see `RESOLVES_AT_KEYDOWN`). Nothing
  // changes at this call site; the handler must simply stay cheap and safe to
  // run mid-dispatch, which tearing down a drag's listeners is.
  useEscapeSurface("gesture", () => cancelActiveGesture());

  // An idle-but-armed quick-fit gadget (a committed roi/cursors sitting with
  // NO drag in progress) clears the same way its own chip dismiss does. Round
  // 3 left this inline, claiming ahead of everything; measured, that cleared a
  // committed ROI out from under a focused workshop while the window stayed
  // open (review finding 3). It is a Stage SELECTION, so it belongs below any
  // open surface. Registered only while there IS something to dismiss — the
  // same "listen while it matters" shape the four Stage deselect hooks use,
  // which also makes the most recently armed selection the one Escape clears.
  // The boolean selector is deliberate: `qfitRoi` changes on every mousemove
  // of a live drag, but this value only flips at its edges.
  const hasIdleGadget = useApp((s) => s.qfitRoi !== null || s.gadgetCursors !== null);
  useEscapeSurface(
    "selection",
    () => {
      useApp.getState().clearQfit();
      return true;
    },
    hasIdleGadget,
  );

  // The LAST tier: revert the armed plot tool to Pointer. With Tiles or a
  // workshop open, Escape dismisses that surface and leaves the tool armed,
  // and the NEXT Escape (nothing left to dismiss) reverts the tool.
  useEscapeSurface("app", () => {
    const s = useApp.getState();
    if (s.plotTool === "pointer" || loadInteractionPrefs().persistentTool) return false;
    s.setPlotTool("pointer");
    return true;
  });
}
