// The eager door to the curve-rows resolver (lib/curveRows.ts), which is a lazy chunk: the code that runs on every launch (a fit's
// inputs, the ROI gadgets, the live reading of the focused plot) only asks THIS module, and only when some curve really has rows of
// its own, so a plot nobody limited never fetches the resolver. The chunk registers itself here when it loads (the plot loads it as
// soon as one of its curves has rows, `rowWindowLoader`); a caller that asks before then is REFUSED with a "still loading" line and
// starts the load, never answered with every row.

import type { CurveRowsInput, CurveSpan } from "./curveRows";

type Impl = Pick<typeof import("./curveRows"), "analysisCurveRows" | "inSpan" | "plotCurveRows" | "curveRowsLayoutRefusal" | "curveRowsRefusal" | "resolveCurveRows">;
let impl: Impl | undefined;

/** Called by lib/curveRows.ts when it loads. */
export const provideCurveRows = (m: Impl): void => { impl = m; };

/** The resolver, or undefined while its chunk has not loaded (starts the load). */
export function curveRowsImpl(): Impl | undefined {
  if (!impl) void import("./curveRows").catch(() => undefined);
  return impl;
}

let live: (() => CurveRowsInput) | undefined;

/** The store registers its reader of the focused plot's curve rows here (`store/curveRowsLive.ts`, loaded with the store), as the
 *  resolver registers itself: a pure helper (`lib/fitselection.ts`) asks `liveRowsNow`, and with no reader registered there is no plot. */
export const provideLiveRows = (fn: () => CurveRowsInput): void => { live = fn; };
export const liveRowsNow = (): CurveRowsInput => live?.() ?? null;

const LOADING = "The curve's own rows are still loading: try again in a moment.";

/** `analysisCurveRows` through the door: no input means no curve has rows (nothing to load). */
export function analysisCurveRowsGate(input: CurveRowsInput | undefined, datasetId: string, yKeys: readonly number[], n: number): { span: CurveSpan | null; refusal: string | null } {
  if (!input) return { span: null, refusal: null };
  const m = curveRowsImpl();
  return m && !input.loading ? m.analysisCurveRows(input, datasetId, yKeys, n) : { span: null, refusal: LOADING };
}

/** Why a tool that reads EVERY row of worksheet `datasetId` (a batch over worksheets, a global fit's members) cannot run on column
 *  `yKey` of the plot's own worksheet while the plot draws only some rows of that curve; null otherwise. A worksheet that is not
 *  the plot's reads all rows, which is right: no plot limits it. */
export function wholeSheetRowsRefusal(datasetId: string, yKey: number, n: number): string | null {
  const c = analysisCurveRowsGate(liveRowsNow(), datasetId, [yKey], n);
  return c.refusal ?? (c.span ? `the graph draws only ${c.span.label} of this curve, and this tool reads every row of the worksheet: clear the curve's rows in its popup, or use Curve Fit` : null);
}
