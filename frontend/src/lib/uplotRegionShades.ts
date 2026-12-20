// Region-shade drawing and the off-scale reference-line marker — a LAZY
// chunk (eager-bundle budget). `lib/uplotOverlays.ts` keeps the eager plugin
// shells (`regionShadePlugin`, `refLinePlugin`) and starts loading this module
// the moment it loads — app startup, long before a plot can carry a shade —
// and every draw after that uses it; a draw in the brief window before it
// lands paints no shade/marker, and the next redraw does.
//
// Publication-figures audit #11: a shade inserted with the old default
// y1 = 0 .. y2 = 1 was invisible on a log axis (0 has no position, so the
// whole rect was skipped) and the export dropped it the same way. A
// `fullHeight` shade spans the plot height in AXES terms — what an x-range
// highlight almost always means — and is the default for a new shade; a
// data-y shade on a log/reciprocal axis with a side <= 0 runs from the plot
// floor instead of vanishing. `calc/figure_decor.py` applies the same rule
// to the export (and reports what it still cannot show). An off-scale
// reference line is named at the plot edge it lies beyond.

import type uPlot from "uplot";

import { RANGE_EDGE_HI, RANGE_EDGE_LO, RANGE_EDGE_PREFIX } from "./rangeEdgeIds";
import { useRangeDrag } from "../store/rangeDragLive";
import { pickRefLine, type RefLineHit } from "./refLineHit";
import { readShadeOpacity } from "./objectLookRead";
import { shadeBox } from "./regionShadeHit";
import { openFigureDialog } from "../store/figureDialogs";
import { refLabelBoxes, refLabelRows } from "./refLabelRows";
import { hasLabelLook, refLabelSpec, refLabelText, refLineStyle } from "./refLineLook";
import { drawReferenceStick } from "./referenceStickOverlay";
import type { RefLine, RegionShade } from "./types";
import { REGION_SHADE_ALPHA } from "./uplotOverlays";
import { pointerOff, pointerVal, scaleVertical } from "./uplotPointerPx";
const MOVE = "mousemove", UP = "mouseup";
// The last press on a reference line, kept outside the plugin: the rebuilt plot must still know the click before it.
let lastRefClick: { id: string | null; time: number } = { id: null, time: 0 };

// The error-bar drawing rides this startup chunk too (lib/uplotErrorDraw.ts).
export { drawErrorBands, drawErrorBars, drawErrorSpans } from "./uplotErrorDraw";
export { drawColorScatter } from "./uplotScatterDraw"; // and the colour-mapped scatter
export { finishLoop, loopInk, strokeRows } from "./uplotLoopLine"; // and a non-monotonic-x line's stroke
export { peakMarkerEditPlugin } from "./peakMarkerHit"; // and the workshop click-to-edit plugins (peak markers, baseline anchors)
export { anchorEditPlugin } from "./uplotAnchors";
export { denseFitPlugin, denseSeries } from "./uplotDenseFit"; // and the smooth fit curve (lib/fitDense.ts)
export { edgeClip, loopPoints } from "./uplotPointClip"; // and the clip of a custom marker glyph

/** `regionShadePlugin`'s drawClear body (see that shell's doc in
 *  lib/uplotOverlays.ts for the z-order and axis rules). */
export function drawRegionShades(u: uPlot, shades: readonly RegionShade[]): void {
  const { ctx } = u;
  const { left, top, width, height } = u.bbox;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  for (const s of shades) {
    ctx.globalAlpha = readShadeOpacity(s.opacity) ?? REGION_SHADE_ALPHA;
    // An x side with no position on this scale (<= 0 on log, 0 on reciprocal) runs from the left edge, as the export does
    // (`calc.figure_decor._floored_span`); both sides missing draws nothing (lib/regionShadeHit).
    const box = shadeBox(u, s, u.bbox, true);
    if (!box) continue;
    const [xa, xb] = box.x;
    const [ya, yb] = box.y;
    ctx.fillStyle = s.fill;
    ctx.fillRect(Math.min(xa, xb), Math.min(ya, yb), Math.abs(xb - xa), Math.abs(yb - ya));
  }
  ctx.restore();
}

/** A reference line whose value is off the current scale draws nothing, so
 *  mark it at the plot edge it lies beyond ("x = 12 ▸") instead of leaving
 *  the user to wonder where it went (audit #11). `side` is that edge. */
export function drawOffScaleRefLine(
  ctx: CanvasRenderingContext2D,
  ln: Pick<RefLine, "axis" | "label">,
  value: number,
  side: "low" | "high",
  bbox: { left: number; top: number; width: number; height: number },
): void {
  const name = ln.label || `${ln.axis} = ${Number(value.toPrecision(4))}`;
  ctx.save();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.85;
  if (ln.axis === "x") {
    const text = side === "low" ? `◂ ${name} (off-scale)` : `${name} (off-scale) ▸`;
    // Along the BOTTOM edge: the legend usually sits in a top corner and hid
    // a top-edge marker in the live check.
    ctx.textAlign = side === "low" ? "left" : "right";
    ctx.textBaseline = "bottom";
    ctx.fillText(text, side === "low" ? bbox.left + 4 : bbox.left + bbox.width - 4, bbox.top + bbox.height - 4);
  } else {
    // Canvas y grows downward: a value above the scale ("high") sits at the
    // top. Left-aligned, away from a top-right legend.
    const text = `${side === "high" ? "▴" : "▾"} ${name} (off-scale)`;
    ctx.textAlign = "left";
    ctx.textBaseline = side === "high" ? "top" : "bottom";
    const y = side === "high" ? bbox.top + 4 : bbox.top + bbox.height - 4;
    ctx.fillText(text, bbox.left + 4, y);
  }
  ctx.restore();
}

/** A line's own colour, width, dash and opacity (`lib/refLineLook.ts`); a line with no look is the dashed hairline in the plot's ink. */
function applyRefStyle(ctx: CanvasRenderingContext2D, ln: RefLine, ink: string): void {
  const st = refLineStyle(ln, ink);
  ctx.strokeStyle = ctx.fillStyle = st.stroke;
  ctx.lineWidth = st.width;
  ctx.setLineDash(st.dash);
  ctx.globalAlpha = st.alpha;
}

/** A label with a look of its own, where `refLabelSpec` puts it. `at` is the line's canvas px (x for a vertical line, y for a horizontal one). */
function drawRefLabel(ctx: CanvasRenderingContext2D, ln: RefLine, at: number, bbox: { left: number; top: number; width: number; height: number }, fontPx: number): void {
  const text = refLabelText(ln);
  if (!text) return;
  const sp = refLabelSpec(ln.axis, ln.look?.lp, ln.look?.la);
  const vertical = ln.axis === "x";
  const x = vertical ? at + sp.dx : bbox.left + sp.frac * bbox.width + sp.dx;
  const y = vertical ? bbox.top + (1 - sp.frac) * bbox.height + sp.dy + sp.dyEm * fontPx : at + sp.dy;
  ctx.save();
  ctx.setLineDash([]);
  ctx.textAlign = sp.ha;
  ctx.textBaseline = sp.va === "baseline" ? "alphabetic" : sp.va === "center" ? "middle" : sp.va;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** A line of the second Y axis has a place only on a plot that has one (a plot without it draws none, as the export does). */
const onThisPlot = (u: uPlot, ln: Pick<RefLine, "axis">): boolean => ln.axis !== "y2" || u.scales.y2 != null;

/** The range edge lines every range tool draws (lib/rangeEdgeIds): a ROW range's ends are drawn but never picked, and hovering one says why. */
export { RANGE_EDGE_PREFIX, RANGE_EDGE_LO, RANGE_EDGE_HI };
export const ROW_EDGE_HINT = "These ends are rows, which have no X position of their own: they cannot be dragged. Type X values to drag the edges.";
const draggable = (ln: RefLine): boolean => !ln.stick && (!ln.id.startsWith(RANGE_EDGE_PREFIX) || (!useRangeDrag.getState().handled && (ln.id === RANGE_EDGE_LO || ln.id === RANGE_EDGE_HI)));
/** The range handles' live position (store/rangeDragLive) for one of the two X edge lines, else the line's own value. */
const liveEdge = (id: string, value: number): number => {
  const live = useRangeDrag.getState().live;
  return live && id === RANGE_EDGE_LO ? live.lo : live && id === RANGE_EDGE_HI ? live.hi : value;
};

/** Draw dashed reference lines at fixed X/Y values, clipped to the plot area.
 *  When `opts.interactive` and `opts.onMove` are given, lines become draggable:
 *  the pointer near a line shows a resize cursor and a drag moves it. The live
 *  position is held plugin-locally (canvas redraw only) and committed to the
 *  store once on release — so the plot isn't rebuilt on every mouse move. */
export function refLinePlugin(
  lines: RefLine[],
  color: string,
  opts?: { onMove?: (id: string, value: number) => void; interactive?: boolean; font?: string},
): uPlot.Plugin {
  // Live override for the line being dragged (null = nothing dragging).
  let dragId: string | null = null;
  let dragValue = 0;

  return {
    hooks: {
      ready:
        opts?.interactive && opts.onMove
          ? (u: uPlot) => {
              const over = u.over;
              const onMove = opts.onMove!;
              // The line's pixel in *plot-area* space (canvasPixels=false), to
              // match pointer coords measured from over's top-left.
              const pick = (clientX: number, clientY: number, keep: (ln: RefLine) => boolean): RefLineHit | null => {
                const rect = over.getBoundingClientRect();
                // A reference stick is only a short mark at the bottom of the
                // plot, but pickRefLine's X-line contract intentionally spans
                // the full plot height. Feeding a dense stick pattern into it
                // would therefore steal zoom/cursor gestures almost
                // everywhere. Pattern positions stay fixed; group styling is
                // edited in the Reference lines Inspector instead.
                const cands = lines.filter((ln) => keep(ln) && onThisPlot(u, ln)).map((ln) => ({
                  id: ln.id,
                  axis: ln.axis,
                  px: u.valToPos(ln.value, ln.axis),
                }));
                // Each scale's offset along its own axis: X is vertical on a turned plot (uplotPointerPx).
                const at = { clientX, clientY };
                return pickRefLine(cands, { x: pointerOff(u, rect, at, "x"), y: pointerOff(u, rect, at, "y") });
              };

              const hit = (clientX: number, clientY: number) => pick(clientX, clientY, (ln) => draggable(ln));
              over.addEventListener(MOVE, (e: MouseEvent) => {
                if (dragId) return; // cursor managed during drag
                const h = hit(e.clientX, e.clientY);
                over.style.cursor = h ? (scaleVertical(u, h.axis) ? "ns-resize" : "ew-resize") : "";
                const rows = h ? null : pick(e.clientX, e.clientY, (ln) => ln.id.startsWith(RANGE_EDGE_PREFIX) && !draggable(ln) && ln.id !== RANGE_EDGE_LO && ln.id !== RANGE_EDGE_HI);
                const tip = rows ? ROW_EDGE_HINT : "";
                if (over.title !== tip) over.title = tip;
              });

              over.addEventListener(
                "mousedown",
                (e: MouseEvent) => {
                  if (e.button !== 0) return;
                  const h = hit(e.clientX, e.clientY);
                  if (!h) return; // not on a line → let uPlot box-zoom proceed
                  e.preventDefault();
                  e.stopPropagation(); // capture-phase: beat uPlot's drag handler
                  // A double-click on the user's own line opens its popup (plan item 56); the press before it is a plain click, which moves nothing.
                  const now = e.timeStamp;
                  const dbl = lastRefClick.id === h.id && now - lastRefClick.time < 400;
                  lastRefClick = dbl ? { id: null, time: 0 } : { id: h.id, time: now };
                  if (dbl && !h.id.startsWith(RANGE_EDGE_PREFIX)) {
                    openFigureDialog({ kind: "refLine", id: h.id });
                    return;
                  }
                  const rect = over.getBoundingClientRect();
                  const valAt = (ev: MouseEvent) => pointerVal(u, rect, ev, h.axis);
                  dragId = h.id;
                  dragValue = lines.find((l) => l.id === h.id)?.value ?? valAt(e);

                  const move = (ev: MouseEvent) => {
                    dragValue = valAt(ev);
                    u.redraw();
                  };
                  const up = (ev: MouseEvent) => {
                    const v = valAt(ev);
                    document.removeEventListener(MOVE, move);
                    document.removeEventListener(UP, up);
                    dragId = null;
                    over.style.cursor = "";
                    // A click that released where it pressed is no drag: it moves nothing.
                    if (ev.clientX !== e.clientX || ev.clientY !== e.clientY) onMove(h.id, v); // commit once
                    // The commit may change nothing (a refused or unchanged edge): draw the line at its stored value
                    // again, or it would stay where it was dropped. A change rebuilds the plot, which redraws anyway.
                    u.redraw();
                  };
                  document.addEventListener(MOVE, move);
                  document.addEventListener(UP, up);
                },
                { capture: true },
              );
            }
          : undefined,
      draw: (u: uPlot) => {
        const { ctx } = u;
        const { left, top, width, height } = u.bbox;
        ctx.save();
        ctx.fillStyle = ctx.strokeStyle = color;
        ctx.font = opts?.font ?? ctx.font;
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 4]);
        const lineHeight = parseFloat(ctx.font) * 1.25;
        // Set, not inherited: the axis numbers drawn before are right-aligned, which put every label across its line.
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        const named = lines.flatMap((ln) => {
          const x = ln.axis === "x" && !ln.stick && ln.label && !hasLabelLook(ln) ? u.valToPos(ln.id === dragId ? dragValue : liveEdge(ln.id, ln.value), "x", true) : NaN;
          return x >= left && x <= left + width ? [{ ln, x, width: ctx.measureText(ln.label!).width }] : [];
        });
        const spots = refLabelRows(named, [left, left + width], 3);
        const boxes: { left: number; top: number; width: number; height: number }[] = [];
        refLabelBoxes.set(u, boxes);
        for (const ln of lines) {
          // Use the live drag value for the line under the cursor.
          const value = ln.id === dragId ? dragValue : liveEdge(ln.id, ln.value);
          if (!Number.isFinite(value) || !onThisPlot(u, ln)) continue;
          ctx.beginPath();
          if (ln.axis === "x") {
            const px = u.valToPos(value, "x", true);
            if (px < left || px > left + width) {
              if (!ln.stick) drawOffScaleRefLine(ctx, ln, value, px < left ? "low" : "high", u.bbox);
              continue;
            }
            if (ln.stick) {
              if (!drawReferenceStick(ctx, ln, px, top, height)) continue;
            } else {
              applyRefStyle(ctx, ln, color);
              ctx.moveTo(px, top);
              ctx.lineTo(px, top + height);
            }
            if (!ln.stick && hasLabelLook(ln)) drawRefLabel(ctx, ln, px, { left, top, width, height }, lineHeight / 1.25);
            else if (!ln.stick && ln.label) {
              const spot = spots[named.findIndex((n) => n.ln === ln)];
              const y = top + ((spot?.row ?? 0) + 1) * lineHeight;
              if (spot && y <= top + height) {
                ctx.fillText(ln.label, spot.left, y);
                boxes.push({ left: spot.left, top: y - lineHeight, width: ctx.measureText(ln.label).width, height: lineHeight * 1.2 });
              }
            }
          } else {
            applyRefStyle(ctx, ln, color);
            const py = u.valToPos(value, ln.axis, true);
            if (py < top || py > top + height || !Number.isFinite(py)) {
              drawOffScaleRefLine(ctx, ln, value, py < top ? "high" : "low", u.bbox);
              continue;
            }
            ctx.moveTo(left, py);
            ctx.lineTo(left + width, py);
            if (hasLabelLook(ln)) drawRefLabel(ctx, ln, py, { left, top, width, height }, lineHeight / 1.25);
            else if (ln.label) ctx.fillText(ln.label, left + 4, py - 3);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.lineWidth = 1;
        }
        ctx.restore();
      },
    },
  };
}
