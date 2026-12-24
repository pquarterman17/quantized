import { useRef, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";

import { handPlace, legendKey, type LegendXY } from "../../lib/legendHand";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { frameAnchorStyle } from "../../lib/uplotFrameVars";
import { openFigureDialog } from "../../store/figureDialogs";
import { useApp, type PlotTool } from "../../store/useApp";
import { ownerDoc } from "../../lib/ownDocument";

/** Pointer travel (px) before a press on the legend box becomes a drag. */
const DRAG_THRESHOLD_PX = 3;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** Position and move behavior for the DOM legend box. */
export function useLegendBox(tool: PlotTool) {
  const legendPos = useApp((s) => s.legendPos);
  const legendXY = useApp((s) => s.legendXY);
  const legendFrameXY = useApp((s) => s.legendFrameXY);
  const legendSize = useApp((s) => s.legendSize);
  const setLegendXY = useApp((s) => s.setLegendXY);
  const boxRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  // The placement of the box with its top-left corner at the client point (held on the stage).
  const placeAt = (clientX: number, clientY: number): LegendXY | null => {
    const stage = boxRef.current?.parentElement;
    const rect = stage?.getBoundingClientRect();
    if (!stage || !rect || rect.width === 0 || rect.height === 0) return null;
    const { width, height } = boxRef.current!.getBoundingClientRect();
    return handPlace(clamp(clientX, rect.left, rect.right), clamp(clientY, rect.top, rect.bottom), width, height, stage);
  };

  // Put the box's corner at the client point, and again while it is not there: leaving the outside column (or a corner)
  // re-lays the plot out, which changes the frame and the box the first placement was worked out from. Bounded.
  const drop = (x: number, y: number, passes = 8) => {
    cancelAnimationFrame(rafRef.current!);
    rafRef.current = requestAnimationFrame(() => {
      const b = boxRef.current?.getBoundingClientRect();
      const xy = passes === 8 || (b && Math.abs(b.left - x) + Math.abs(b.top - y) > 1) ? placeAt(x, y) : null;
      if (xy) setLegendXY(xy);
      if (passes) drop(x, y, passes - 1);
    });
  };

  // The box background: the box itself or the content wrapper's empty space
  // (row gaps, and whatever an enlarged box adds), never a row.
  const isBoxSurface = (e: ReactMouseEvent) =>
    e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("qzk-legend-content");

  const onBoxMouseDown = (e: ReactMouseEvent) => {
    // An applied Origin page's legend has static rows (no handlers): a drag that starts ON a row's text moves the box too, as a user
    // grabs the text, not the few pixels of frame. Loaded on that press only (./legendRowGrip); a live legend keeps its rows for channel DnD.
    if (tool === "pointer" && !isBoxSurface(e)) void runLazy("Moving the legend…", () => import("../../lib/legendRowGrip")).then((m) => m.gripRow(e, boxRef.current, drop), onLoadFailure);
    if (tool !== "pointer" || e.button !== 0 || !isBoxSurface(e)) return;
    e.preventDefault();
    let recorded = false;
    const [sx, sy] = [e.clientX, e.clientY];
    // Where on the box the press landed: the box keeps that grip under the
    // cursor instead of snapping its top-left corner to it.
    const box = boxRef.current?.getBoundingClientRect();
    const [gx, gy] = box ? [sx - box.left, sy - box.top] : [0, 0];
    const doc = ownerDoc(boxRef.current); // the window the box is shown in
    const onMove = (ev: MouseEvent) => {
      // A click with a little hand jitter is not a drag: it must neither move
      // the box nor spoil the double-click that opens legend formatting.
      if (!recorded && Math.hypot(ev.clientX - sx, ev.clientY - sy) < DRAG_THRESHOLD_PX) return;
      const [x, y] = [ev.clientX - gx, ev.clientY - gy];
      if (!recorded) {
        if (!placeAt(x, y)) return;
        useApp.getState().recordHistory("move legend");
        recorded = true;
      }
      drop(x, y);
    };
    const onUp = () => {
      doc.removeEventListener("mousemove", onMove);
      doc.removeEventListener("mouseup", onUp);
    };
    doc.addEventListener("mousemove", onMove);
    doc.addEventListener("mouseup", onUp);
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
  const [x, y, px, py] = xy;
  // `max-content`: a free box is as wide as its rows wherever it stands (a saved size still wins)
  const style: Record<string, string | number> = { left: "auto", right: "auto", top: "auto", bottom: "auto", width: "max-content" };
  if (px === undefined) return { ...style, left: `${x * 100}%`, top: `${y * 100}%`, "--lg-k": legendKey(xy) };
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
