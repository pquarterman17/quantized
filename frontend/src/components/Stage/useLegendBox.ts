import { useEffect, useRef, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";

import type { LegendXY } from "../../lib/legendHand";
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

/** A free position's CSS: a hand placement pins the box's recorded edge to the plot frame (the stage where there is none). */
function freeStyle(xy: LegendXY): CSSProperties {
  const [x, y, px, py, wide] = xy;
  // `--lg-k`: its place, for the settle (lib/legendSettle) and the export of an older save, which measures this box.
  const style: Record<string, string | number> = { left: "auto", right: "auto", top: "auto", bottom: "auto", "--lg-k": String(xy) };
  if (px === undefined) return { ...style, left: `${x * 100}%`, top: `${y * 100}%` } as CSSProperties; // drawn as the release that wrote it drew it
  style.width = "max-content"; // a hand-placed box is as wide as its rows wherever it stands (a saved size wins), or wraps where it did
  if (wide) style["--lg-w"] = `${wide}px`;
  const at = (near: string, far: string, size: string, f: number, p: number) => {
    const v = `calc(var(--qz-frame-${near}, 0px) + var(--qz-frame-${size}, 100%) * ${f})`;
    style[p ? far : near] = p ? `calc(100% - ${v})` : v;
  };
  at("left", "right", "width", x, px);
  at("top", "bottom", "height", y, py!);
  return style;
}

/** The legend box's inline placement — frame anchor > free position > (none:
 *  the corner class places it) — plus a saved size. Shared with the
 *  unfocused window's read-only legend (gap audit 2 #3). */
export function legendBoxStyle(
  frameXY: [number, number] | null,
  xy: LegendXY | null,
  size: [number, number] | null,
): CSSProperties | undefined {
  const base: CSSProperties | undefined = frameXY
    ? frameAnchorStyle(frameXY)
    : xy
      ? freeStyle(xy)
      : undefined;
  return size ? { ...base, width: size[0], height: size[1] } : base;
}
