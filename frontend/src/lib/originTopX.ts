// The upper layer of a top-X window (`overlayTopXPair`, F-1662) read in the X units of the layer below it. The plot has one X
// scale, the lower layer's: the upper layer's curves are mapped onto it (`onMainX`), and so is EVERYTHING else of that layer that
// stands at an x, or a line at 0.5 of the top axis would be drawn at 0.5 of the bottom one. What cannot be mapped keeps the two
// layers two panels (`mapsToHostX`), each on its own axes. Lazy: only the Origin apply (`originOverlayFigure`) imports this.

import type { ErrorBinding } from "./errorRoles";
import { textColumnLabels, type OverlayBound } from "./originOverlay";
import type { Dataset, OriginCurve, OriginFigure } from "./types";

/** `host x = scale * own x + shift`; a negative scale where one of the two axes runs right to left. */
export interface XMap { scale: number; shift: number }

/** The members of `OriginFigure` that hold an x of the layer's own axis, all mapped below. `originTopX.test.ts` reads the type and
 *  fails on a member with an x that is neither here nor among the ones only a refused layer has. */
export const MAPPED = ["annotation_marks", "region_shades", "ref_lines", "data_marks", "drawn_shapes", "legend_pos", "legend_boxes"] as const;

/** The plot kinds drawn point by point at their X; every other one bins, sorts or turns its columns. */
const XY_KINDS = new Set<string>(["column", "area", "stacked_area", "step", "step_pre", "step_mid"] satisfies NonNullable<OriginCurve["plotType"]>[]);

type Loose = OriginFigure & { axes_exchanged?: boolean };
const has = (f: OriginFigure, keys: readonly (keyof OriginFigure)[]): boolean => keys.some((k) => !!f[k]);

/** Can the layer `top` be drawn on the X axis of `host`? Both X scales are plain (linear; a logarithmic one is refused by the
 *  caller), neither layer is turned, and `top` holds nothing that is drawn by its own reading of X. */
export function mapsToHostX(host: OriginFigure, top: OriginFigure): boolean {
  const plain = (f: Loose): boolean => !f.x_scale_type && !f.axes_exchanged && !f.axis_scale_not_drawn?.some((a) => a.startsWith("x"));
  if (!plain(host) || !plain(top)) return false;
  if (has(top, ["map", "ternary", "coordinates", "pie", "bar_categories", "stat_layer", "stat_box", "stat_brackets", "hist_bins", "bin_x", "tick_names", "typed_ticks", "marginal_strip", "ridge", "map_colorbar_of"])) return false;
  if ((top.drawn_shapes?.length || top.data_marks?.length) && (host.y_scale_type || top.y_scale_type)) return false; // drawn on the left axis
  return (top.curves ?? []).every((c) => !c.vector && !c.histBins && (!c.plotType || XY_KINDS.has(c.plotType)));
}

/** `f` with every object that stands at an x moved onto the host's X by `m`, and the host's X axis as its own. */
export function figureOnHostX(host: OriginFigure, f: OriginFigure, m: XMap): OriginFigure {
  const x = (v: number): number => m.scale * v + m.shift;
  const ends = <T extends { x1: number; x2: number }>(s: T): T => ({ ...s, x1: x(s.x1), x2: x(s.x2) });
  const at = <T extends { x: number }>(p: T): T => ({ ...p, x: x(p.x) });
  return {
    ...f,
    x_from: host.x_from, x_to: host.x_to, x_step: host.x_step,
    x_title: host.x_title, x_title_hidden: host.x_title_hidden, // the layer's own title is the top axis's (`topXAxis`)
    ...(f.annotation_marks ? { annotation_marks: f.annotation_marks.map(at) } : {}),
    ...(f.region_shades ? { region_shades: f.region_shades.map((s) => { const e = ends(s); return { ...e, x1: Math.min(e.x1, e.x2), x2: Math.max(e.x1, e.x2) }; }) } : {}),
    // a line on the frame's edge has no value: "from" is the left edge of both layers
    ...(f.ref_lines ? { ref_lines: f.ref_lines.map((ln) => (ln.axis === "x" && ln.value !== undefined ? { ...ln, value: x(ln.value) } : ln)) } : {}),
    ...(f.data_marks ? { data_marks: f.data_marks.map(ends) } : {}),
    ...(f.drawn_shapes ? { drawn_shapes: f.drawn_shapes.map((s) => ({ ...ends(s), ...(s.pts ? { pts: s.pts.map(([px, py]) => [x(px), py] as [number, number]) } : {}) })) } : {}),
    ...(f.legend_pos ? { legend_pos: at(f.legend_pos) } : {}),
    ...(f.legend_boxes ? { legend_boxes: f.legend_boxes.map((b) => ({ ...b, pos: at(b.pos) })) } : {}),
  };
}

/** `host` with the drawn lines and marks of `up` (already on its X) added: a shape has no axis of its own and is drawn on the left
 *  one, so its ends move to the same height of the frame there (as `pairShapes` does on a page of panels, F-1545). */
export function withShapesOf(host: OriginFigure, up: OriginFigure): OriginFigure {
  if (host.y_scale_type || up.y_scale_type) return host; // a probability or ln axis is no straight map of the height
  const flat = (v: number, log: boolean): number => (log ? Math.log10(v) : v);
  const [a, b] = [flat(up.y_from, up.y_log), flat(up.y_to, up.y_log)];
  const [c, d] = [flat(host.y_from, host.y_log), flat(host.y_to, host.y_log)];
  const y = (v: number): number => {
    const t = c + ((flat(v, up.y_log) - a) / (b - a)) * (d - c);
    return host.y_log ? 10 ** t : t;
  };
  const ends = <T extends { y1: number; y2: number }>(s: T): T => ({ ...s, y1: y(s.y1), y2: y(s.y2) });
  return {
    ...host,
    ...(up.data_marks?.length ? { data_marks: [...(host.data_marks ?? []), ...up.data_marks.map(ends)] } : {}),
    ...(up.drawn_shapes?.length
      ? { drawn_shapes: [...(host.drawn_shapes ?? []), ...up.drawn_shapes.map((s) => ({ ...ends(s), ...(s.pts ? { pts: s.pts.map(([px, py]) => [px, y(py)] as [number, number]) } : {}) }))] }
      : {}),
  };
}

/** The layer's columns with their X on the host's: `bound` re-pointed at copies of their datasets whose X is mapped by `m`, one copy
 *  per (dataset, X column), so curves that shared an X block still share one. Y values are untouched. An X error bar is a length on
 *  that axis: it is scaled, and the two sides change places where the map turns the axis round. */
export function onMainX(bound: OverlayBound[], roles: ErrorBinding[], m: XMap): { bound: OverlayBound[]; roles: ErrorBinding[] } {
  const lengths = new Set(roles.filter((r) => r.axis === "x").map((r) => r.channel)); // overlay columns, one per `bound`
  const copies = new Map<string, Dataset>();
  const moved = bound.map((b, i) => {
    const at = b.xText ? `t:${b.xText}` : b.xCh;
    const key = `${b.ds.id}#${at}`;
    let ds = copies.get(key);
    if (!ds) {
      const d = b.ds.data;
      const n = b.xText ? textColumnLabels(d, b.xText).length : 0; // text cells stand at 1, 2, ... (`assembleOverlay`)
      const xs = b.xText ? d.time.map((_, r) => (r < n ? r + 1 : NaN)) : b.xCh === -2 ? d.time : d.values.map((row) => row?.[b.xCh] ?? NaN);
      ds = { ...b.ds, id: `${b.ds.id}#topx${at}`, data: { ...d, time: Array.from(xs, (x) => m.scale * x + m.shift) } };
      copies.set(key, ds);
    }
    const on = { ...b, ds, xCh: -2, xText: undefined };
    return lengths.has(i) ? { ...on, yCh: scaledColumn(ds, b.yCh, Math.abs(m.scale)) } : on;
  });
  const side = (r: ErrorBinding): ErrorBinding => (r.axis === "x" && m.scale < 0 && r.side !== "both" ? { ...r, side: r.side === "+" ? "-" : "+" } : r);
  return { bound: moved, roles: roles.map(side) };
}

/** One more column of the copy `ds`: its column `ch` times `by` (the column itself may be plotted too). Its channel. */
function scaledColumn(ds: Dataset, ch: number, by: number): number {
  const d = ds.data;
  const width = d.labels.length;
  ds.data = {
    ...d,
    values: d.values.map((row) => { const next = row.slice(); next[width] = row[ch] == null ? row[ch] : row[ch] * by; return next; }),
    labels: [...d.labels, d.labels[ch]],
    units: [...d.units, d.units[ch]],
  };
  return width;
}
