// Every field of a `SeriesStyle` that NAMES A COLUMN follows a column removal, insert or move (wave 53): ONE place, so the next such field has
// one list to join (the guard in `styleChannelRemap.test.ts` fails on a numeric key that is in neither list below).
//   - a moved or shifted column keeps its reference;
//   - a removed column drops only what cannot be drawn without it: `sizeBy`, `colorBy`, `markerTextFrom`, a `fill` band against it, the whole
//     `labels` record of a label column, the whole `vectors` when an arrow column is gone (its `colorBy` alone when only the colour column is),
//     so the curve draws plainly and never over another column.
// A text column is picked by name (no index; a legacy label `key` of -1 maps to itself). Edits `styles` in place: the caller passes the fresh
// copy its own channel remap just made. `remapOneStyle` is the same rule for one style (a legacy figure's positional list).

import type { ExportSeriesStyle } from "./publicationStyles";
import type { SeriesStyle } from "./seriesStyleTypes";

/** Numeric keys of a `SeriesStyle` that name a column, by path ("vectors.x2"), and the plain numbers. The guard test reads both. */
export const STYLE_COLUMN_KEYS = ["sizeBy", "colorBy", "markerTextFrom", "fill.vs", "labels.key", "vectors.x2", "vectors.y2", "vectors.angle", "vectors.mag", "vectors.colorBy"] as const;

type Remap = (channel: number) => number | null;
const same = <T>(a: T, b: T): boolean => a === b;

export function remapOneStyle(style: SeriesStyle, remap: Remap): SeriesStyle {
  let out = style;
  const set = (patch: Partial<SeriesStyle>): void => void (out = { ...out, ...patch });
  const drop = (...keys: (keyof SeriesStyle)[]): void => {
    out = { ...out };
    for (const k of keys) delete out[k];
  };
  for (const k of ["sizeBy", "colorBy"] as const) {
    const v = out[k];
    if (typeof v !== "number") continue;
    const n = remap(v);
    if (n === null) {
      if (k === "colorBy") drop(k, "colorScale"); // its scale / fixed range went with the column
      else drop(k, "sizeMin", "sizeMax", "sizeScale");
    }
    else if (!same(n, v)) set({ [k]: n });
  }
  const text = out.markerTextFrom;
  if (typeof text === "number") {
    const n = remap(text);
    if (n === null) drop("markerTextFrom");
    else if (n !== text) set({ markerTextFrom: n });
  }
  const fill = out.fill;
  if (fill && typeof fill === "object") {
    const n = remap(fill.vs);
    if (n === null) drop("fill");
    else if (n !== fill.vs) set({ fill: { vs: n } });
  }
  const labels = out.labels;
  if (labels?.key !== undefined) {
    const n = remap(labels.key);
    if (n === null) drop("labels");
    else if (n !== labels.key) set({ labels: { ...labels, key: n } });
  }
  const v = out.vectors;
  if (v) {
    const cols = ["x2", "y2", "angle", "mag"] as const;
    const moved: Partial<Record<(typeof cols)[number] | "colorBy", number>> = {};
    let gone = false;
    for (const k of cols) {
      if (typeof v[k] !== "number") continue;
      const n = remap(v[k]);
      if (n === null) gone = true;
      else moved[k] = n;
    }
    if (gone) drop("vectors");
    else {
      let next = { ...v, ...moved };
      if (typeof v.colorBy === "number") {
        const n = remap(v.colorBy);
        if (n === null) delete next.colorBy;
        else next = { ...next, colorBy: n };
      }
      if (cols.some((k) => next[k] !== v[k]) || next.colorBy !== v.colorBy) set({ vectors: next });
    }
  }
  return out;
}

export function remapStyleChannels(styles: Record<number, SeriesStyle>, remap: Remap): Record<number, SeriesStyle> {
  for (const [ch, style] of Object.entries(styles)) {
    const next = remapOneStyle(style, remap);
    if (next !== style) styles[Number(ch)] = next;
  }
  return styles;
}

/** The same rule for a pinned publication style (`ExportSeriesStyle`: `size_by`, `color_by` and a fill band's `vs` are channel indices on the wire). */
export function remapExportStyle(style: ExportSeriesStyle | null, remap: Remap): ExportSeriesStyle | null {
  if (!style) return style;
  const out = { ...style };
  for (const k of ["size_by", "color_by"] as const) {
    if (typeof out[k] !== "number") continue;
    const n = remap(out[k]);
    if (n === null) delete out[k];
    else out[k] = n;
  }
  if (out.fill && typeof out.fill === "object") {
    const n = remap(out.fill.vs);
    if (n === null) delete out.fill;
    else out.fill = { vs: n };
  }
  return out;
}

type CurveViews = Record<string, { seriesStyles?: Record<number, unknown>; seriesLabels?: Record<number, unknown> }>;
const rekey = <T>(rec: Record<number, T> | undefined, remap: Remap): Record<number, T> | undefined => {
  if (!rec) return rec;
  const out: Record<number, T> = {};
  for (const [k, v] of Object.entries(rec)) {
    const c = remap(Number(k));
    if (c !== null) out[c] = v;
  }
  return Object.keys(out).length ? out : undefined;
};

/** The per-panel views of an imported page (`PlotView.panelViews`): a curve's override of a panel drawn from sheet `datasetId` follows its
 *  column through a removal, insert or move, and the override of a removed column goes. The same object when nothing moves. */
export function remapPanelViews<V extends CurveViews>(views: V | undefined, datasetId: string, remap: Remap): V | undefined {
  if (!views) return views;
  let out: CurveViews | undefined;
  for (const [key, v] of Object.entries(views)) {
    if (!key.endsWith(`@${datasetId}`) || (!v.seriesStyles && !v.seriesLabels)) continue;
    const styles = rekey(v.seriesStyles, remap);
    const labels = rekey(v.seriesLabels, remap);
    if (JSON.stringify([styles, labels]) === JSON.stringify([v.seriesStyles, v.seriesLabels])) continue;
    const { seriesStyles: _s, seriesLabels: _l, ...rest } = v;
    void _s; void _l;
    out ??= { ...views };
    out[key] = { ...rest, ...(styles ? { seriesStyles: styles } : {}), ...(labels ? { seriesLabels: labels } : {}) };
  }
  return (out as V | undefined) ?? views;
}
