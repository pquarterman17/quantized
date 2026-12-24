import { useEffect, useRef, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";

import { frameAnchorStyle } from "../../lib/uplotFrameVars";
import { preloadLegendMove, withLegendMove } from "../../lib/legendMoveLoader";
import { openFigureDialog } from "../../store/figureDialogs";
import { useApp, type PlotTool } from "../../store/useApp";

const OWN_DRAG = ".it[data-live], button, input, [class*='qzk-legend-resize'], [role='menu']";

/** Position and move behavior for the DOM legend box. */
export function useLegendBox(tool: PlotTool) {
  const legendPos = useApp((s) => s.legendPos);
  const legendXY = useApp((s) => s.legendXY);
  const legendFrameXY = useApp((s) => s.legendFrameXY);
  const legendSize = useApp((s) => s.legendSize);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => void preloadLegendMove(), []);

  // Anywhere on the box moves it, except a row that drags itself (its drag moves the box too, store/legendDragTargets),
  // a control, a resize edge or the row menu.
  const onBoxMouseDown = (e: ReactMouseEvent) => {
    const box = boxRef.current;
    if (tool !== "pointer" || e.button !== 0 || !box || (e.target as HTMLElement).closest(OWN_DRAG)) return;
    e.preventDefault();
    const press = { x: e.clientX, y: e.clientY };
    withLegendMove((m) => m.dragLegend(press, box));
  };

  // A row's swatch and label handle their own double-click (PlotLegend). Everything else on
  // the legend (frame, padding, title, a row's empty space) reaches here and opens the popup.
  const onBoxDoubleClick = (e: ReactMouseEvent) => {
    if (tool !== "pointer" || (e.target as HTMLElement).closest("button, input, .qzk-legend-toggle, .qzk-legend-label, [class*='qzk-legend-resize']")) return;
    // Legend formatting (entries, corner, visibility); "Reset position" (the
    // old double-click action) lives in that dialog.
    openFigureDialog({ kind: "legend" });
  };

  return {
    boxRef, legendPos, isFree: !!legendFrameXY || !!legendXY,
    style: legendBoxStyle(legendFrameXY, legendXY, legendSize), onBoxMouseDown, onBoxDoubleClick,
  };
}

/** The legend box's inline placement — frame anchor > free fraction > (none:
 *  the corner class places it) — plus a saved size. Shared with the
 *  unfocused window's read-only legend (gap audit 2 #3). */
export function legendBoxStyle(
  frameXY: [number, number] | null,
  xy: [number, number] | null,
  size: [number, number] | null,
): CSSProperties | undefined {
  const base: CSSProperties | undefined = frameXY
    ? frameAnchorStyle(frameXY)
    : xy
      ? { left: `${xy[0] * 100}%`, top: `${xy[1] * 100}%`, right: "auto", bottom: "auto" }
      : undefined;
  return size ? { ...base, width: size[0], height: size[1] } : base;
}
