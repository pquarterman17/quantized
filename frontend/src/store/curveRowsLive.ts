// The curve rows of the FOCUSED plot, as an analysis reads them (lib/curveRows.ts is the one resolver; this only reads the
// store). `liveCurveRows` for a handler or a run, `useCurveRows` for a render: both answer from the focused window's live view
// (`seriesStyles`, the worksheet it shows, and whether its layout applies curve rows at all).

import { useMemo } from "react";

import { curveRowsLayoutRefusal, plotCurveRows, type CurveRowsInput } from "../lib/curveRows";
import { useApp, type AppState } from "./useApp";

type Live = Pick<AppState, "activeId" | "seriesStyles" | "facetKey" | "groupKey" | "polarMode" | "statMode" | "stackMode" | "xFmt">;

const of = (s: Live): CurveRowsInput => plotCurveRows(s.activeId, s.seriesStyles, curveRowsLayoutRefusal(s));

/** The rows the focused plot gives each of its curves, now. */
export const liveCurveRows = (): CurveRowsInput => of(useApp.getState());

/** The same, as a render input: recomputed only when the plot's own inputs change. */
export function useCurveRows(): CurveRowsInput {
  const activeId = useApp((s) => s.activeId);
  const seriesStyles = useApp((s) => s.seriesStyles);
  const facetKey = useApp((s) => s.facetKey);
  const groupKey = useApp((s) => s.groupKey);
  const polarMode = useApp((s) => s.polarMode);
  const statMode = useApp((s) => s.statMode);
  const stackMode = useApp((s) => s.stackMode);
  const xFmt = useApp((s) => s.xFmt);
  return useMemo(() => of({ activeId, seriesStyles, facetKey, groupKey, polarMode, statMode, stackMode, xFmt }), [activeId, seriesStyles, facetKey, groupKey, polarMode, statMode, stackMode, xFmt]);
}
