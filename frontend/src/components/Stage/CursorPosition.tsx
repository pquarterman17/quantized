// Reads the pointer's position on the focused graph into store/cursorPosition for the status bar, under every tool
// (the plot's own readout card is the Data cursor's). Listens on the stage, not on uPlot, so it needs no plot rebuild.

import { useEffect, useRef, type RefObject } from "react";
import type uPlot from "uplot";

import { ownerWin } from "../../lib/ownDocument";
import type { PlotPayload } from "../../lib/plotdata";
import { useCursorPosition, type CursorText } from "../../store/cursorPosition";
import { timeText } from "../../lib/uplotPointerTools";

/** How close (px) the pointer must be to a curve for its name to show. */
const NEAR_PX = 24;

/** A value as precise as one pixel can tell: the digits stop where the next pixel's value starts to differ. */
export function atPixel(v: number, nextPixel: number): string {
  const step = Math.abs(nextPixel - v);
  if (!Number.isFinite(v) || !(step > 0)) return Number.isFinite(v) ? v.toPrecision(4) : "—";
  const size = Math.max(Math.abs(v), step);
  const decimals = Math.ceil(-Math.log10(step) - 1e-6);
  if (size >= 1e6 || size < 1e-3) return v.toExponential(Math.min(6, Math.max(1, decimals + Math.floor(Math.log10(size)))));
  return v.toFixed(Math.min(8, Math.max(0, decimals)));
}

/** The text for a pointer at (`left`, `top`) px inside the plot frame. */
export function cursorText(u: uPlot, payload: PlotPayload, left: number, top: number): CursorText {
  const turned = u.scales.x?.ori === 1; // a horizontal bar graph: X runs up the page
  const along = turned ? top : left;
  const across = turned ? left : top;
  let near: { gap: number; s: number } | null = null;
  const idx = u.posToIdx(along);
  payload.series.forEach((_, i) => {
    const v = u.data[i + 1]?.[idx];
    const line = u.series[i + 1];
    if (v == null || !line?.show) return;
    const gap = Math.abs(u.valToPos(v, line.scale ?? "y") - across);
    if (gap <= NEAR_PX && (near === null || gap < near.gap)) near = { gap, s: i };
  });
  const hit = near as { gap: number; s: number } | null;
  const yKey = (hit && u.series[hit.s + 1]?.scale) ?? u.series[1]?.scale ?? "y";
  const read = (pos: number, key: string) => {
    const v = u.posToVal(pos, key);
    return timeText(u, key, v) ?? atPixel(v, u.posToVal(pos + 1, key));
  };
  const units = new Set(payload.series.filter((_, i) => u.series[i + 1]?.show).map((s) => s.unit));
  const yUnit = hit ? payload.series[hit.s].unit : units.size === 1 ? [...units][0] : "";
  const join = (text: string, unit: string | undefined) => (unit ? `${text} ${unit}` : text);
  return { x: join(read(along, "x"), payload.xUnit), y: join(read(across, yKey), yUnit), curve: hit ? payload.series[hit.s].label || null : null };
}

export default function CursorPosition({ plotRef, payload }: { plotRef?: RefObject<uPlot | null>; payload: PlotPayload }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const stage = mark.current?.parentElement;
    if (!stage) return;
    const win = ownerWin(stage);
    let frame = 0;
    const set = (at: CursorText | null) => {
      if (at !== null || useCursorPosition.getState().at !== null) useCursorPosition.setState({ at });
    };
    const onMove = (e: PointerEvent) => {
      const { clientX, clientY } = e;
      win.cancelAnimationFrame(frame);
      frame = win.requestAnimationFrame(() => {
        const u = plotRef?.current;
        const r = u?.over?.getBoundingClientRect();
        const inside = r && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
        set(u && inside ? cursorText(u, payload, clientX - r.left, clientY - r.top) : null);
      });
    };
    const onLeave = () => {
      win.cancelAnimationFrame(frame);
      set(null);
    };
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerleave", onLeave);
    return () => {
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      onLeave();
    };
  }, [plotRef, payload]);
  return <span ref={mark} hidden />;
}
