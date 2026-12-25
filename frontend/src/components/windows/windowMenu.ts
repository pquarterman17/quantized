// GUI_INTERACTION #8 residual: the window title-bar's FIXED actions
// (duplicate/pin/link-cycle/bg-cycle/close) as context-action registry
// entries, so the title-bar right-click menu (`WindowTitleButtons`) and any
// future consumer share ONE definition per action instead of a third
// hand-rolled item list (the palette already has its own via
// `useWindowCommands.ts` — see the label-parity note below for why that one
// stays separate rather than being replaced by this registry).
//
// LABEL PARITY (pinned by windowMenu.test.ts): these labels deliberately
// match `useWindowCommands.ts`'s palette Action labels verbatim
// ("Duplicate window", "Pin window",
// "Link window group (1 / 2 / 3 / off)",
// "Window background (theme / light / dark)", "Close window") so a user
// doesn't have to learn two names for "pin this window" depending on
// whether they right-clicked the title bar or opened ⌘K. But note the
// semantic difference: these entries target THIS window (`t.win.id`) via a
// right-click on ITS OWN title bar; `useWindowCommands`'s palette actions
// always target the FOCUSED window (`s.focusedWindowId`) — two different
// targets, intentionally identical wording.

import { nextPlotBg, type PlotWindow } from "../../lib/plotview";
import type { ContextAction } from "../../lib/contextActions";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { useApp } from "../../store/useApp";
import { forceHydrate } from "../../store/windowHydration";

export interface WindowActionTarget {
  win: PlotWindow;
}

export const windowCoreActions: ContextAction<WindowActionTarget>[] = [
  {
    id: "window.saveFigure",
    label: "Save editable figure",
    hidden: (t) => t.win.kind !== "plot",
    run: (t) => useApp.getState().saveFigure(t.win.id),
  },
  {
    id: "window.saveFigureAs",
    label: "Save editable figure as…",
    hidden: (t) => t.win.kind !== "plot",
    run: (t) => {
      void runLazy("Loading window actions…", () => import("./figureLifecycleUi")).then(
        (module) => module.saveFigureAs(t.win.id),
        onLoadFailure,
      );
    },
  },
  {
    id: "window.duplicate",
    label: "Duplicate window",
    run: (t) => {
      const s = useApp.getState();
      const id = s.duplicateWindow(t.win.id);
      if (id) s.focusWindow(id);
    },
  },
  // Link + pin only make sense on a kind:"plot" window — same guard
  // `WindowTitleButtons`'s ⧟/⚲ buttons already use (a snapshot is never
  // dataset-bound; a worksheet/map document window has no XY axes to sync).
  {
    id: "window.pin",
    label: "Pin window",
    hidden: (t) => t.win.kind !== "plot",
    checked: (t) => t.win.pinned,
    run: (t) => useApp.getState().toggleWindowPin(t.win.id),
  },
  {
    id: "window.linkCycle",
    label: "Link window group (1 / 2 / 3 / off)",
    hidden: (t) => t.win.kind !== "plot",
    // P3.4 slice 4: a window joining a cross-window sync group needs a live
    // uPlot instance to register with (lib/windowsync's `registerSyncPlot`
    // only runs from PlotViewport's create effect) — never leave it a
    // placeholder.
    run: (t) => (forceHydrate(t.win.id), useApp.getState().cycleWindowLinkGroup(t.win.id)),
  },
  // Bg applies to the plot PAGE draw colours — plot + snapshot only, the
  // same gate the physical ◐ button uses (a worksheet/map document window
  // draws its own surfaces, so offering the cycle would be a dead action).
  {
    id: "window.bgCycle",
    label: "Window background (theme / light / dark)",
    hidden: (t) => t.win.kind !== "plot" && t.win.kind !== "snapshot",
    run: (t) => {
      const s = useApp.getState();
      s.setWindowBg(t.win.id, nextPlotBg(t.win.bg));
    },
  },
];

/** Put a window in a link group, or out of them (null). A linked window needs its live plot to sync with. */
export function setWindowLink(id: string, group: number | null): void {
  forceHydrate(id);
  useApp.getState().cycleWindowLinkGroup(id, group);
}

export const setWindowBackground = (id: string, bg: PlotWindow["bg"]): void => useApp.getState().setWindowBg(id, bg);

/** Plain (no confirm/danger) — matches the existing ✕ button's directness. */
export const windowCloseAction: ContextAction<WindowActionTarget> = {
  id: "window.close",
  label: "Close window",
  run: (t) => {
    void runLazy("Loading window actions…", () => import("./figureLifecycleUi")).then(
      (module) => module.closeFigureWindow(t.win.id),
      onLoadFailure,
    );
  },
};

/** Every window action, flat — for callers that don't care about layout. */
export const windowActions: ContextAction<WindowActionTarget>[] = [...windowCoreActions, windowCloseAction];
