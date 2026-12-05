// A popup opened on one panel of an imported page, or on one cell of a panel window: the panel's context, from selectors that return
// stable references (the object itself is built in a memo, never inside a selector).

import { useMemo } from "react";

import { panelContext, type PanelCtx } from "../../../lib/panelScope";
import { useApp } from "../../../store/useApp";

export function usePanelScope(scope: { panel: string } | undefined): PanelCtx | null {
  const composition = useApp((s) => s.composition);
  const panelViews = useApp((s) => s.panelViews);
  const plotWindows = useApp((s) => s.plotWindows);
  const datasets = useApp((s) => s.datasets);
  const xFmt = useApp((s) => s.xFmt);
  const yFmt = useApp((s) => s.yFmt);
  const axisLabelStyles = useApp((s) => s.axisLabelStyles);
  const showGrid = useApp((s) => s.showGrid);
  return useMemo(
    () => (scope ? panelContext({ composition, panelViews, plotWindows, datasets, xFmt, yFmt, axisLabelStyles, showGrid }, scope.panel) : null),
    [scope, composition, panelViews, plotWindows, datasets, xFmt, yFmt, axisLabelStyles, showGrid],
  );
}
