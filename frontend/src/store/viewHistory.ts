// The zoom / pan history of the plots (Previous view, Next view), split out of ./history. Each step belongs to ONE graph:
// the document, plot window and dataset it was made on. Previous / Next view walk the steps of the graph in front only;
// Ctrl+Z reaches the same steps through ./undoRoute, which also holds the model of how the two histories interleave.

import { fixedLim, type HalfLim } from "../lib/axisLim";
import type { ExtraYAxis } from "../lib/multiYModel";
import { workflowPrefsSlot } from "../lib/workflowPrefs";
import { endRun, stampStep, viewPairing } from "./historyNav";
import type { AppState } from "./useApp";

export interface ViewSnapshot {
  xLim: HalfLim | null;
  yLim: HalfLim | null;
  /** Only when the plot has a secondary y axis; absent leaves `y2Lim` alone. */
  y2Lim?: [number, number] | null;
  /** Y3+ ranges by axis number (lib/multiY.ts); absent leaves them alone. */
  yN?: Record<number, [number, number] | null>;
}

/** Everything a view step can change, as the store holds it. */
export type StoredView = Pick<AppState, "xLim" | "yLim" | "xStep" | "yStep" | "y2Lim" | "y2Step" | "yAxes">;

export interface ViewHistoryEntry {
  before: ViewSnapshot;
  after: ViewSnapshot;
  /** The store when the step was recorded: the tick steps Back brings back, and what Ctrl+Z needs to return an auto axis to auto. */
  live: StoredView;
  /** The graph it was made on. */
  doc: AppState["docEpoch"];
  win: string | null;
  ds: string | null;
}

export interface ViewHistorySlice {
  viewHistory: ViewHistoryEntry[];
  viewFuture: ViewHistoryEntry[];
  recordView: (before: ViewSnapshot, after: ViewSnapshot) => void;
  backView: () => void;
  forwardView: () => void;
}

export const storedView = ({ xLim, yLim, xStep, yStep, y2Lim, y2Step, yAxes }: StoredView): StoredView => ({ xLim, yLim, xStep, yStep, y2Lim, y2Step, yAxes });

const y2Patch = ({ y2Lim, yN }: ViewSnapshot, s: { yAxes: ExtraYAxis[] }) => ({
  ...(y2Lim === undefined ? {} : { y2Lim, y2Step: null }),
  ...(yN ? { yAxes: s.yAxes.map((a, i) => (i + 3 in yN ? { ...a, lim: yN[i + 3], step: null } : a)) } : {}),
});

/** Was `step` made on the graph now in front? */
export const isOwnStep = (s: AppState, step: ViewHistoryEntry): boolean =>
  step.win === s.focusedWindowId && step.ds === s.activeId && step.doc === s.docEpoch;

/** The newest step of the graph in front that Previous (or, with `next`, Next) view would take. */
export const ownStep = (s: AppState, next?: boolean): ViewHistoryEntry | undefined =>
  (next ? s.viewFuture : s.viewHistory).filter((e) => isOwnStep(s, e)).at(-1);

/** Move `step` to the other view stack. */
export function movedStep(s: AppState, step: ViewHistoryEntry, next?: boolean): Partial<AppState> {
  stampStep(step);
  const [from, to] = next ? [s.viewFuture, s.viewHistory] : [s.viewHistory, s.viewFuture];
  const left = from.filter((e) => e !== step);
  const gained = [...to, step].slice(-workflowPrefsSlot.load().undoDepth);
  return next ? { viewFuture: left, viewHistory: gained } : { viewHistory: left, viewFuture: gained };
}

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;

export function createViewHistorySlice(set: SliceSet, get: () => AppState): ViewHistorySlice {
  const walk = (next?: boolean) =>
    viewPairing.current?.through(get, set, next ? "forward" : "back") || set((s) => {
      const step = ownStep(s, next);
      if (!step) return { status: `No ${next ? "later" : "earlier"} view of this graph` };
      const to = next ? step.after : step.before;
      return {
        ...endRun(s),
        ...movedStep(s, step, next),
        xLim: to.xLim,
        yLim: to.yLim,
        xStep: next ? null : step.live.xStep,
        yStep: next ? null : step.live.yStep,
        ...y2Patch(to, s),
        ...viewPairing.current?.walked(s, step, next),
        status: next ? "Forward to next plot view" : "Back to previous plot view",
      };
    });
  return {
    viewHistory: [],
    viewFuture: [],
    recordView: (before, after) =>
      set((s) => {
        if (
          before.xLim?.[0] === after.xLim?.[0] && before.xLim?.[1] === after.xLim?.[1] &&
          before.yLim?.[0] === after.yLim?.[0] && before.yLim?.[1] === after.yLim?.[1] &&
          (before.xLim === null) === (after.xLim === null) &&
          (before.yLim === null) === (after.yLim === null) &&
          String(before.y2Lim) === String(after.y2Lim) && JSON.stringify(before.yN) === JSON.stringify(after.yN)
        ) return {};
        // A reset of a view that is on auto already (a double-click reports itself twice) moves nothing.
        if (!(after.xLim || after.yLim || s.xLim || s.yLim || s.y2Lim || s.yAxes.some((a) => a.lim))) return {};
        // A committed half-open limit (a side on auto) is what Back restores, not the live numbers.
        const open = (lim: HalfLim | null, live: HalfLim | null) => (lim && !fixedLim(lim) ? lim : live);
        const step: ViewHistoryEntry = {
          before: { ...before, xLim: open(s.xLim, before.xLim), yLim: open(s.yLim, before.yLim) },
          after, live: storedView(s), doc: s.docEpoch, win: s.focusedWindowId, ds: s.activeId,
        };
        return {
          ...endRun(s),
          viewHistory: movedStep(s, step, true).viewHistory,
          viewFuture: s.viewFuture.filter((e) => !isOwnStep(s, e)),
          xLim: after.xLim,
          yLim: after.yLim,
          xStep: null,
          yStep: null,
          ...y2Patch(after, s),
          status: "Plot view changed",
        };
      }),
    backView: () => void walk(),
    forwardView: () => void walk(true),
  };
}
