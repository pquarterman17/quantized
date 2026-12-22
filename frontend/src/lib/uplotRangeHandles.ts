// Drag handles for the focused analysis tool's committed X range (Curve Fit's fit range, Peaks' range, every range
// tool the same): a grip tab on each edge resizes it, the grip bar along the top of the band moves the whole range.
// A LAZY plugin (the tool-dock chunk, lib/uplotToolPlugins.ts); `buildOpts` adds it when the plot carries the range's
// two edge lines and this chunk has loaded; while it is there (`useRangeDrag.handled`) the edge lines are not dragged as
// plain lines (refLinePlugin), and until it loads they are.
//
// A drag is held in this plugin and in `store/rangeDragLive` while it goes, so nothing on the plot rebuilds per move:
// the From / To boxes and Curve Fit's out-of-date flag follow the live range, the canvas redraws, and the range is
// written once on release (`store/rangeEdges.moveRange`, one step of the tool's own undo). Esc, through the shared
// gesture registry, drops the drag and leaves the range where it was. X is read through uPlot's own scale, so a log
// or reversed X axis maps the same way. A turned plot (X up the side) keeps the plain edge-line drag.

import type uPlot from "uplot";

import { setActiveGestureCancel } from "./gestureCancel";
import { RANGE_EDGE_HI, RANGE_EDGE_LO } from "./rangeEdgeIds";
import { pointerOff, scaleVertical } from "./uplotPointerPx";
import { setRangeLive, useRangeDrag } from "../store/rangeDragLive";
import { useRangeEdges } from "../store/rangeEdges";
import { ownerDoc } from "./ownDocument";

const MOVE = "mousemove", UP = "mouseup";
/** Css px: how near an edge the pointer grabs it, the grip tab's size, and the height of the grip bar. */
const GRAB = 6, TAB_W = 9, TAB_H = 22, BAR_H = 14;

type Part = "lo" | "hi" | "move";

/** Which part of the range handles lies under plot-area offset (`px`, `py`) given the edges' css px, or null. */
export function pickRangeHandle(pxLo: number, pxHi: number, px: number, py: number): Part | null {
  const dLo = Math.abs(px - pxLo), dHi = Math.abs(px - pxHi);
  if (Math.min(dLo, dHi) <= GRAB) return dLo <= dHi ? "lo" : "hi";
  return py >= 0 && py <= BAR_H && px > Math.min(pxLo, pxHi) && px < Math.max(pxLo, pxHi) ? "move" : null;
}

/** The legend boxes over this plot, in canvas px (what the draw hook paints in). */
function legendRects(u: uPlot): { x: number; y: number; w: number; h: number }[] {
  const over = u.over.getBoundingClientRect();
  const k = u.over.offsetWidth > 0 ? u.bbox.width / u.over.offsetWidth : 1;
  const boxes = u.root.closest(".qzk-stage")?.querySelectorAll(":scope > .qzk-legend") ?? [];
  return [...boxes].map((el) => el.getBoundingClientRect()).map((r) => ({ x: u.bbox.left + (r.left - over.left) * k, y: u.bbox.top + (r.top - over.top) * k, w: r.width * k, h: r.height * k }));
}

export function rangeHandlesPlugin(lo: number, hi: number, accent: string, opts?: { interactive?: boolean }): uPlot.Plugin {
  let live: { lo: number; hi: number } | null = null; // the drag's range while it goes
  const range = () => live ?? { lo, hi };
  return {
    hooks: {
      ready: opts?.interactive
        ? (u: uPlot) => {
            const over = u.over;
            if (scaleVertical(u, "x")) return; // a turned plot keeps the plain edge-line drag
            useRangeDrag.setState({ handled: true });
            const css = (v: number) => u.valToPos(v, "x");
            const part = (e: MouseEvent): Part | null => {
              if (scaleVertical(u, "x")) return null;
              const rect = over.getBoundingClientRect();
              const r = range();
              return pickRangeHandle(css(r.lo), css(r.hi), pointerOff(u, rect, e, "x"), e.clientY - rect.top);
            };
            over.addEventListener(MOVE, (e: MouseEvent) => {
              if (live) return;
              const p = part(e);
              over.style.cursor = p === "move" ? "grab" : p ? "ew-resize" : "";
            });
            over.addEventListener("mousedown", (e: MouseEvent) => {
              if (e.button !== 0) return;
              const p = part(e);
              if (!p) return;
              e.preventDefault();
              e.stopPropagation(); // capture-phase: beat uPlot's box zoom and the edge lines' own drag
              const rect = over.getBoundingClientRect();
              const start = { lo, hi };
              const toolId = useRangeEdges.getState().focused;
              const grab = pointerOff(u, rect, e, "x");
              const base = { lo: css(start.lo), hi: css(start.hi) };
              over.style.cursor = p === "move" ? "grabbing" : "ew-resize";
              const at = (ev: MouseEvent) => {
                const d = pointerOff(u, rect, ev, "x") - grab;
                const next = p === "move"
                  ? { lo: u.posToVal(base.lo + d, "x"), hi: u.posToVal(base.hi + d, "x") }
                  : { lo: p === "lo" ? u.posToVal(base.lo + d, "x") : start.lo, hi: p === "hi" ? u.posToVal(base.hi + d, "x") : start.hi };
                return { ...next, ok: Number.isFinite(next.lo) && Number.isFinite(next.hi) && next.lo < next.hi };
              };
              const end = () => {
                ownerDoc(u.over).removeEventListener(MOVE, move);
                ownerDoc(u.over).removeEventListener(UP, up);
                over.style.cursor = "";
                setActiveGestureCancel(null);
                live = null;
                setRangeLive(null);
              };
              const move = (ev: MouseEvent) => {
                const next = at(ev);
                if (!next.ok) return; // an edge may not cross the other: the range stays where the last valid move put it
                live = next;
                if (toolId) setRangeLive({ toolId, ...next });
                u.redraw();
              };
              const up = (ev: MouseEvent) => {
                const there = at(ev); // released across the other edge: refused, with the typed range's own reason, nothing moves
                end();
                if (there.lo !== start.lo || there.hi !== start.hi) useRangeEdges.getState().moveRange?.(there.lo, there.hi); // commit once
                u.redraw(); // a refused or unchanged range is drawn at its stored place again
              };
              setActiveGestureCancel(() => {
                end();
                u.redraw();
              });
              ownerDoc(u.over).addEventListener(MOVE, move);
              ownerDoc(u.over).addEventListener(UP, up);
            }, { capture: true });
          }
        : undefined,
      destroy: opts?.interactive ? () => useRangeDrag.setState({ handled: false }) : undefined,
      draw: (u: uPlot) => {
        if (scaleVertical(u, "x")) return;
        const { ctx } = u;
        const { left, top, width, height } = u.bbox;
        const k = u.over.offsetWidth > 0 ? width / u.over.offsetWidth : 1; // canvas px per css px
        const r = range();
        const a = u.valToPos(r.lo, "x", true), b = u.valToPos(r.hi, "x", true);
        if (!Number.isFinite(a) || !Number.isFinite(b)) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, width, height);
        ctx.clip();
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.07;
        ctx.fillRect(Math.min(a, b), top, Math.abs(b - a), height);
        // The grip bar and tabs are left out where a legend stands: its glass is translucent, so a tab drawn under it
        // shows through the legend's text. The edges stay grabbable below it (an edge is hit at any height).
        const covered = legendRects(u);
        if (covered.length > 0) {
          ctx.beginPath();
          ctx.rect(0, 0, u.ctx.canvas.width, u.ctx.canvas.height);
          for (const c of covered) ctx.rect(c.x, c.y, c.w, c.h);
          ctx.clip("evenodd");
        }
        ctx.globalAlpha = 0.22;
        ctx.fillRect(Math.min(a, b), top, Math.abs(b - a), BAR_H * k);
        ctx.globalAlpha = 1;
        for (const x of [a, b]) {
          const w = TAB_W * k;
          ctx.fillStyle = accent;
          ctx.fillRect(x - w / 2, top, w, TAB_H * k);
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = k;
          ctx.beginPath();
          for (const dx of [-1.5, 1.5]) {
            ctx.moveTo(x + dx * k, top + 8 * k);
            ctx.lineTo(x + dx * k, top + (TAB_H - 7) * k);
          }
          ctx.stroke();
        }
        ctx.restore();
      },
    },
  };
}

/** The handles for the two edge lines among `lines` (the range tool's X range), or undefined when the plot has none. */
export function rangeHandlesFor(lines: readonly { id: string; value: number }[], accent: string): uPlot.Plugin | undefined {
  const [lo, hi] = [RANGE_EDGE_LO, RANGE_EDGE_HI].map((id) => lines.find((l) => l.id === id)?.value);
  return lo === undefined || hi === undefined ? undefined : rangeHandlesPlugin(lo, hi, accent, { interactive: true });
}
