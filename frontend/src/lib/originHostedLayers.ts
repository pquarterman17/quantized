// Overlaid Origin layers whose own Y axis is NOT drawn (XRD Graph4: card sticks and a second pattern stand over the first
// one, `layer.y.showLabels` 0 on both). The Stage has one Y axis and one right-hand Y2, so a page of three or more
// coincident layers used to keep the first layer's curves only (the spatial merge DROPPED the rest, F-1173). A hidden
// axis needs no numbers, so its layer's curves are drawn on the host's Y by the one exact linear map that lines up the
// two layers' Y ranges over the shared frame, the way `overlayTopXPair` maps a top X axis. Fails closed: every
// condition below has to hold for EVERY hosted layer, else the page opens as before.

import type { OriginFigure } from "./types";
import { framesCoincide } from "./originPanels";
import { sameAxisRange } from "./originSameRange";
import type { OverlayBound } from "./originOverlay";
import type { Dataset } from "./types";

/** `host y = scale * own y + shift`. */
export interface YMap {
  scale: number;
  shift: number;
}

const hides = (f: OriginFigure, axis: string): boolean => ((f as OriginFigure & { tick_labels_hidden?: string[] }).tick_labels_hidden ?? []).includes(axis);
const exchanged = (f: OriginFigure): boolean => !!(f as OriginFigure & { axes_exchanged?: boolean }).axes_exchanged;
const linearY = (f: OriginFigure): boolean => !f.y_log && !f.x_log && Number.isFinite(f.y_from) && Number.isFinite(f.y_to) && f.y_to !== f.y_from;

/** The linear map from `f`'s Y onto `host`'s Y (both span the same frame height). */
export function hostedYMap(host: OriginFigure, f: OriginFigure): YMap {
  const scale = (host.y_to - host.y_from) / (f.y_to - f.y_from);
  return { scale, shift: host.y_from - scale * f.y_from };
}

/** `{ host, hosted }` when `family` (one window's layers) is three or more layers on ONE frame and X range, linear,
 *  with curves, and every layer above the first hides its own Y numbers (Origin draws no Y axis for it); null otherwise. */
export function hostedLayerGroup<T extends { figure: OriginFigure }>(family: T[]): { host: T; hosted: T[] } | null {
  if (family.length < 3) return null;
  const sorted = [...family].sort((a, b) => (a.figure.layer ?? 1) - (b.figure.layer ?? 1));
  const [host, ...hosted] = sorted;
  const h = host.figure;
  if (!(h.curves ?? []).length || !h.frame || !linearY(h)) return null;
  for (const m of hosted) {
    const f = m.figure;
    if (!(f.curves ?? []).length || !f.frame || !framesCoincide(h.frame, f.frame)) return null;
    if (!linearY(f) || !sameAxisRange(h.x_from, h.x_to, h.x_log, f.x_from, f.x_to, f.x_log)) return null;
    if (!hides(f, "y") || exchanged(f) !== exchanged(h)) return null;
    if (f.curves?.some((c) => c.xRows || c.rowFilter || Object.keys(c).some((k) => /^(yErr|xErr|errBand)/.test(k)))) return null; // error bars would need their own scale; row views are not copied
  }
  return { host, hosted };
}

/** `bound` re-pointed at copies of their datasets whose Y column is mapped by `m`; one copy per (dataset, Y column). */
export function onHostY(bound: OverlayBound[], m: YMap, legend: boolean): OverlayBound[] {
  const copies = new Map<string, Dataset>();
  return bound.map((b) => {
    const key = `${b.ds.id}#${b.yCh}`;
    let ds = copies.get(key);
    if (!ds) {
      const d = b.ds.data;
      const values = d.values.map((row) => {
        const r = row ? row.slice() : row;
        if (r && Number.isFinite(r[b.yCh])) r[b.yCh] = m.scale * r[b.yCh] + m.shift;
        return r;
      });
      ds = { ...b.ds, id: `${b.ds.id}#hy${b.yCh}`, data: { ...d, values } };
      copies.set(key, ds);
    }
    return { ...b, ds, ...(legend ? {} : { legendLabel: "" }) };
  });
}

/** `origin_overlay_hosted` (F-1220): each hosted overlay column (from `first`, in the order `onHostY` puts them) -> `[scale, shift, title]`, the map
 *  that drew it on the host's Y and the layer's own Y title (else its column's unit): the hover readout takes the map back off and names the layer's axis. */
export function hostedReadMap(first: number, parts: readonly { fig: OriginFigure; map: YMap; bound: readonly OverlayBound[] }[]): Record<number, [number, number, string]> {
  const out: Record<number, [number, number, string]> = {};
  let col = first;
  for (const p of parts) for (const b of p.bound) out[col++] = [p.map.scale, p.map.shift, (p.fig.y_title || p.fig.y2_title || b.unit || "").trim()];
  return out;
}

/** `f` with its notes, drawn lines, data marks and Y reference lines moved onto the host's Y and its ranges set to the host's (the notes' clamp). */
export function figureOnHostY(host: OriginFigure, f: OriginFigure): OriginFigure {
  const m = hostedYMap(host, f);
  const y = (v: number): number => m.scale * v + m.shift;
  return {
    ...f,
    y_from: host.y_from,
    y_to: host.y_to,
    annotation_marks: (f.annotation_marks ?? []).map((a) => ({ ...a, y: y(a.y) })),
    drawn_shapes: (f.drawn_shapes ?? []).map((s) => ({ ...s, y1: y(s.y1), y2: y(s.y2), ...(s.pts ? { pts: s.pts.map(([px, py]) => [px, y(py)] as [number, number]) } : {}) })),
    ...(f.data_marks ? { data_marks: f.data_marks.map((d) => ({ ...d, y1: y(d.y1), y2: y(d.y2) })) } : {}),
    ...(f.ref_lines ? { ref_lines: f.ref_lines.map((ln) => (ln.axis === "y" && ln.value !== undefined ? { ...ln, value: y(ln.value) } : ln)) } : {}), // its Y reference lines too (F-1560)
  };
}
