// The focused window's axis fields, as one stable object for `useStatStage` (`axes`): each field is its own store
// selector, so the object changes only when one of the page's axis settings does (a Zustand selector must not build
// a fresh object on every read).

import { useMemo } from "react";

import type { StatAxisFields } from "../../lib/statAxisView";
import { useApp } from "../../store/useApp";

export function useStatAxisFields(): StatAxisFields {
  const xLim = useApp((s) => s.xLim);
  const yLim = useApp((s) => s.yLim);
  const xScale = useApp((s) => s.xScale);
  const yScale = useApp((s) => s.yScale);
  const xStep = useApp((s) => s.xStep);
  const yStep = useApp((s) => s.yStep);
  const xFmt = useApp((s) => s.xFmt);
  const yFmt = useApp((s) => s.yFmt);
  const xReversed = useApp((s) => s.xReversed);
  const xAxisLabel = useApp((s) => s.xAxisLabel);
  const yAxisLabel = useApp((s) => s.yAxisLabel);
  const axisLabelStyles = useApp((s) => s.axisLabelStyles);
  const showAxisBox = useApp((s) => s.showAxisBox);
  const frameSides = useApp((s) => s.statPicks?.dist2Extra?.frameSides); // an imported page: the lines Origin draws
  const axisDecimals = useApp((s) => s.statPicks?.dist2Extra?.axisDecimals); // and the decimals it prints
  return useMemo(
    () => ({ xLim, yLim, xScale, yScale, xStep, yStep, xFmt, yFmt, xReversed, xAxisLabel, yAxisLabel, axisLabelStyles, showAxisBox, ...(frameSides ? { frameSides } : {}), ...(axisDecimals ? { axisDecimals } : {}) }),
    [xLim, yLim, xScale, yScale, xStep, yStep, xFmt, yFmt, xReversed, xAxisLabel, yAxisLabel, axisLabelStyles, showAxisBox, frameSides, axisDecimals],
  );
}
