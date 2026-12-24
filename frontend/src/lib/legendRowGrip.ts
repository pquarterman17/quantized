// Lazy half of the legend box drag: a press ON a row (text or swatch) of an applied Origin page's static legend. Only loaded on that
// press, so the eager chunk keeps just the box-surface drag. A press with no travel stays a click (static rows have no click handler).
import { useApp } from "../store/useApp";
import type { LegendXY } from "./legendHand";
import { ownerDoc } from "./ownDocument";

const DRAG_THRESHOLD_PX = 3;

export function gripRow(
  e: { button: number; clientX: number; clientY: number; target: EventTarget },
  boxEl: HTMLElement | null,
  placeAt: (x: number, y: number) => LegendXY | null,
  setLegendXY: (xy: LegendXY) => void,
): void {
  if (e.button !== 0 || !useApp.getState().legendStatic || (e.target as HTMLElement).closest("button, input, [class*='qzk-legend-resize']")) return;
  const [sx, sy, box] = [e.clientX, e.clientY, boxEl?.getBoundingClientRect()];
  const [gx, gy] = box ? [sx - box.left, sy - box.top] : [0, 0];
  const doc = ownerDoc(e.target as Node); // the window the press is in
  let recorded = false;
  const onMove = (ev: MouseEvent) => {
    if (!recorded && Math.hypot(ev.clientX - sx, ev.clientY - sy) < DRAG_THRESHOLD_PX) return;
    const xy = placeAt(ev.clientX - gx, ev.clientY - gy);
    if (!xy) return;
    if (!recorded) {
      useApp.getState().recordHistory("move legend");
      recorded = true;
    }
    setLegendXY(xy);
  };
  const onUp = () => {
    doc.removeEventListener("mousemove", onMove);
    doc.removeEventListener("mouseup", onUp);
  };
  doc.addEventListener("mousemove", onMove);
  doc.addEventListener("mouseup", onUp);
}
