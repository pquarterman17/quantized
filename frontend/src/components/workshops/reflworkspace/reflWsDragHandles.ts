// Reflectometry workspace: where the selected layer's handles are on the SLD plot, and what each is called. Pure.
//
// The handles follow the MODEL's values (not the curves the server last drew), so a handle is under the pointer at once while
// the curves catch up. Thickness and roughness sit on the layer's surface-side interface; the plateaus on the layer's depth range.

import { MAG_UNIT_LABEL, perAngstromSq, type MagUnit } from "../../../lib/reflMagUnit";
import { dragTarget, KIND_FIELD, KIND_TIP, KIND_WORD, xOf, yOf, type Axes, type DragKind, type Hit } from "./reflWsDrag";
import { exactShown } from "./reflWsCells";
import type { Strip } from "./reflWsStrip";
import { valueOf } from "./reflWsSharing";
import type { SampleId, WsModel } from "./reflWsTypes";

export interface Handle extends Hit {
  /** The knob's centre, px of the plot box. */
  cx: number;
  cy: number;
  /** What a screen reader reads: "Nickel thickness", and the value with its unit. */
  name: string;
  valueText: string;
  tip: string;
  /** Why it cannot be dragged, or null. */
  locked: string | null;
  /** The value in stored units, and the axis it is on. */
  value: number;
}

const ARROW_GAP = 11;
const PLATEAU_MIN = 10;

/** "9.408 ×10⁻⁶ Å⁻²", "199.99 Å": a value as a handle reads it. */
export function valueText(kind: DragKind, v: number, unit: MagUnit): string {
  const x = Number(exactShown(KIND_FIELD[kind], v, unit).toPrecision(5));
  if (kind === "thickness" || kind === "roughness") return `${x} Å`;
  return `${x} ${kind === "msld" ? MAG_UNIT_LABEL[unit] : "10⁻⁶ Å⁻²"}`;
}

/** The handles of layer `layerId` on the plot, for data set `sample`. Those off the plot area are left out. */
export function plotHandles(model: WsModel, strip: Strip, layerId: string, sample: SampleId, unit: MagUnit, a: Axes): Handle[] {
  const at = model.layers.findIndex((l) => l.id === layerId);
  const seg = strip.layers.find((l) => l.layerId === layerId);
  if (at < 0 || !seg) return [];
  const name = model.layers[at].name || `Layer ${at}`;
  const right = a.left + a.width;
  const bottom = a.top + a.height;
  const out: Handle[] = [];
  const add = (kind: DragKind, h: Omit<Hit, "id" | "kind">, cx: number, cy: number, v: number, side?: -1 | 1): void => {
    const t = dragTarget(model, layerId, kind, sample);
    out.push({ ...h, id: side ? `${kind}${side}` : kind, kind, ...(side ? { side } : {}), cx, cy, name: `${name} ${KIND_WORD[kind]}`, valueText: valueText(kind, v, unit), tip: KIND_TIP[kind], locked: t.ok ? null : t.why, value: v });
  };
  const val = (kind: DragKind): number => valueOf(model, layerId, KIND_FIELD[kind], sample)?.value ?? 0;
  const x0 = Math.max(a.left, Number.isFinite(seg.from) ? xOf(a, seg.from) : a.left);
  const x1 = Math.min(right, Number.isFinite(seg.to) ? xOf(a, seg.to) : right);
  // The surface-side interface: thickness (a film) and roughness (every layer below the ambient).
  const edge = Number.isFinite(seg.to) ? xOf(a, seg.to) : null;
  if (edge !== null && edge >= a.left && edge <= right) {
    if (seg.kind === "film") add("thickness", { ax: edge, ay: a.top + 2, bx: edge, by: bottom - 2 }, edge, a.top + a.height / 2, val("thickness"));
    if (at > 0) {
      const above = valueOf(model, model.layers[at - 1].id, "sld", sample)?.value ?? 0;
      const here = val("sld");
      const cy = Math.min(bottom - 8, Math.max(a.top + 8, yOf(a, ((above + here) / 2) * 1e6, 0)));
      const ppa = a.width / (a.max - a.min);
      const sigma = val("roughness");
      for (const side of [-1, 1] as const) {
        const cx = edge + side * (sigma * ppa + ARROW_GAP);
        if (cx > a.left && cx < right) add("roughness", { ax: cx, ay: cy - 7, bx: cx, by: cy + 7 }, cx, cy, sigma, side);
      }
    }
  }
  // The plateaus: SLD on the left axis, the chosen data set's magnetic SLD on the right one.
  if (x1 - x0 >= 2) {
    const mid = (x0 + x1) / 2;
    const half = Math.max(PLATEAU_MIN, (x1 - x0) / 2);
    const bar = (cy: number): Pick<Hit, "ax" | "ay" | "bx" | "by"> => ({ ax: Math.max(a.left, mid - half), ay: cy, bx: Math.min(right, mid + half), by: cy });
    const sld = val("sld");
    const ys = yOf(a, sld * 1e6, 0);
    if (ys >= a.top && ys <= bottom && !(seg.kind !== "film" && x1 - x0 < 2)) add("sld", bar(ys), mid, ys, sld);
    if (a.y2) {
      const m = val("msld");
      const ym = yOf(a, m * perAngstromSq(unit), 1);
      if (ym >= a.top && ym <= bottom) add("msld", bar(ym), mid, ym, m);
    }
  }
  return out;
}
