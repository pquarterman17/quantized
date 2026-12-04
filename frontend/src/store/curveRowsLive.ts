// The curve rows of the FOCUSED plot, as an analysis reads them (lib/curveRows.ts is the one resolver; this only reads the
// store). `liveCurveRows` for a handler or a run, `useCurveRows` for a render: both answer from the focused window's live view
// (`seriesStyles`, the worksheet it shows, and whether its layout applies curve rows at all).

import type { CurveRowsInput } from "../lib/curveRows";
import { curveRowsImpl, provideLiveRows } from "../lib/curveRowsGate";
import { useApp, type AppState } from "./useApp";

export type Live = Pick<AppState, "activeId" | "seriesStyles" | "facetKey" | "groupKey" | "polarMode" | "statMode" | "stackMode" | "xFmt">;

/** null while no curve has rows (nothing is loaded for it); else the resolver's answer, or, until its chunk arrives, an input every
 *  consumer refuses with "still loading" (`analysisCurveRowsGate` never answers it with every row). */
export const curveRowsOf = (s: Live): CurveRowsInput => {
  if (!Object.values(s.seriesStyles).some((st) => st?.rows)) return null;
  const m = curveRowsImpl();
  return m ? m.plotCurveRows(s.activeId, s.seriesStyles, m.curveRowsLayoutRefusal(s)) : { datasetId: s.activeId ?? "", byChannel: {}, loading: true };
};

/** The rows the focused plot gives each of its curves, now. */
export const liveCurveRows = (): CurveRowsInput => curveRowsOf(useApp.getState());
provideLiveRows(liveCurveRows); // pure helpers ask the gate, never the store
