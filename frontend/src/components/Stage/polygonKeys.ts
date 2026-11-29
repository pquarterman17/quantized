// The Polygon tool's keyboard editing, pure: the polygon, the selected vertex and the map's
// axes in, what the key does out. Without a selected vertex the arrow keys move the whole
// polygon; with one they move just that vertex. `[` / `]` step the selection (through "none"),
// `I` inserts a vertex at the middle of the edge after the selected one, Delete / Backspace
// removes the selected vertex (with none selected the hook removes the whole polygon, as
// before). One step is one map cell (Shift: ten), the box's own nudge size, in DATA units and
// never past the map's edge. A refusal comes back as a `status` with `danger`.

import { isDeleteKey } from "../../lib/deleteKey";
import type { MapPayload } from "../../lib/mapdataFetch";
import { clampShift, insertVertex, moveVertex, removeVertex, translatePolygon, type RoiPolygon } from "../../lib/roiPolygon";
import { dataToPx } from "./mapRender";

export interface PolygonKey {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

export interface PolygonKeyResult {
  polygon?: RoiPolygon;
  selected?: number;
  status?: string;
  danger?: boolean;
}

const cell = (axis: number[]): number => (axis.length >= 2 ? Math.abs(axis[1]! - axis[0]!) : 1);
const range = (axis: number[]): [number, number] => [axis[0]!, axis[axis.length - 1]!];

/** +1 when increasing `axis` data moves right (x) / up (y) on screen, else -1 (a reversed axis). */
function screenSign(payload: MapPayload, which: "x" | "y"): number {
  const [x0, x1] = range(payload.xAxis);
  const [y0, y1] = range(payload.yAxis);
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const d = which === "x" ? (x1 - x0) / 100 : (y1 - y0) / 100;
  const a = dataToPx(payload, 600, 400, mx, my);
  const b = dataToPx(payload, 600, 400, which === "x" ? mx + d : mx, which === "y" ? my + d : my);
  if (!a || !b) return 1;
  return which === "x" ? (b[0] >= a[0] ? 1 : -1) : b[1] <= a[1] ? 1 : -1;
}

export function polygonKey(ev: PolygonKey, poly: RoiPolygon, selected: number, payload: MapPayload): PolygonKeyResult | null {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;
  const n = poly.points.length;
  const arrow: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  const dir = arrow[ev.key];
  if (dir) {
    const k = ev.shiftKey ? 10 : 1;
    const dx = dir[0] * k * cell(payload.xAxis) * screenSign(payload, "x");
    const dy = dir[1] * k * cell(payload.yAxis) * screenSign(payload, "y");
    const xr = range(payload.xAxis);
    const yr = range(payload.yAxis);
    if (selected >= 0) {
      const [sx, sy] = clampShift([poly.points[selected]!], dx, dy, xr, yr);
      return { polygon: moveVertex(poly, selected, poly.points[selected]![0] + sx, poly.points[selected]![1] + sy) };
    }
    const [sx, sy] = clampShift(poly.points, dx, dy, xr, yr);
    return { polygon: translatePolygon(poly, sx, sy) };
  }
  if (ev.key === "]" || ev.key === "[") {
    const next = ev.key === "]" ? (selected + 2) % (n + 1) - 1 : (selected + n + 1) % (n + 1) - 1;
    return { selected: next, status: next < 0 ? "Polygon: no vertex selected; the arrow keys move the whole polygon." : `Polygon: vertex ${next + 1} of ${n} selected; the arrow keys move it.` };
  }
  if (ev.key === "i" || ev.key === "I") {
    if (selected < 0) return { status: "Polygon: select a vertex with [ or ] first; I adds a vertex after it.", danger: true };
    const a = poly.points[selected]!;
    const b = poly.points[(selected + 1) % n]!;
    return { polygon: insertVertex(poly, selected, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2), selected: selected + 1, status: `Polygon: vertex added; now ${n + 1} vertices.` };
  }
  if (selected >= 0 && isDeleteKey(ev)) {
    const out = removeVertex(poly, selected);
    if ("problem" in out) return { status: out.problem, danger: true };
    return { polygon: out.polygon, selected: -1, status: `Polygon: vertex removed; ${n - 1} vertices left.` };
  }
  return null;
}
