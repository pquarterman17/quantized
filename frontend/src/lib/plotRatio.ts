// The ONE place a plot's pixel ratio is read (plans/MULTI_WINDOW_PLAN.md step 5b). Each plot is drawn at the ratio of the window it
// is in (scripts/uplotPerWindowRatio.mjs; `u.pxRatio`), which can differ from the main window's. Anything that turns CSS px into
// canvas px or back, for a plot, asks here: `plotRatio(u)` when the plot is in reach, `plotRatio()` inside one of its draw hooks or
// pointer handlers (uPlot sets the plot's ratio as ambient on every entry: construct, commit, mouse move, posToVal).
// A direct read of `devicePixelRatio` or `uPlot.pxRatio` elsewhere is the main window's, which is wrong for a plot in another
// window; ownDocument.ratchet.test.ts pins the few places that may.

type Ratio = { __qzPlotPx?: number; devicePixelRatio?: number };

export const plotRatio = (u?: object | null): number =>
  (u as { pxRatio?: number } | null | undefined)?.pxRatio || (globalThis as Ratio).__qzPlotPx || (globalThis as Ratio).devicePixelRatio || 1;
