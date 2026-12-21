// Result marks on a window's report figure: the points a window marks on its own plot (Tc, the film
// thickness peak, Hc / Mr / Ms), each with a legend entry, and a thick bar for its error. A frozen figure
// has no reference lines or annotations, so each mark is a series of its own (markers, and a line for the
// ± span), appended as extra rows of the draft's data. Pure.

import type { StatisticalResultFigureDraft } from "./statisticalResultFigures";

export interface MarkPoint { x: number; y: number; xErr?: number | null }
export interface MarkGroup {
  /** The legend entry, the window's own words for it ("Tc = 9.8 ± 0.99 K"). */
  label: string;
  color: string;
  points: readonly MarkPoint[];
  markerSize?: number;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** `draft` with one marker series per group, and a bar series (legend entry "± error", since the marker label already carries the value) when a point has an x error. */
export function withMarkSeries(draft: StatisticalResultFigureDraft, groups: readonly MarkGroup[]): StatisticalResultFigureDraft {
  const live = groups.filter((g) => g.points.some((p) => finite(p.x) && finite(p.y)));
  if (!live.length) return draft;
  const base = draft.data;
  const nCols = base.labels.length;
  const extraCols: { label: string; style: Record<string, unknown>; rows: [number, number][] }[] = [];
  for (const g of live) {
    const pts = g.points.filter((p) => finite(p.x) && finite(p.y));
    extraCols.push({ label: g.label, style: { width: 0, marker: true, markerSize: g.markerSize ?? 7, color: g.color, explicit: true }, rows: pts.map((p) => [p.x, p.y]) });
    const bars = pts.filter((p) => finite(p.xErr) && p.xErr > 0);
    if (bars.length) {
      extraCols.push({
        label: "± error", style: { width: 4, marker: false, color: g.color, explicit: true },
        rows: bars.flatMap((p) => [[p.x - p.xErr!, p.y], [p.x + p.xErr!, p.y], [p.x + p.xErr!, Number.NaN]] as [number, number][]),
      });
    }
  }
  const time = [...base.time];
  const values = base.values.map((r) => [...r, ...extraCols.map(() => Number.NaN)]);
  extraCols.forEach((col, c) => {
    for (const [x, y] of col.rows) {
      const row = new Array<number>(nCols + extraCols.length).fill(Number.NaN);
      row[nCols + c] = y;
      time.push(x);
      values.push(row);
    }
  });
  const added = extraCols.map((_, c) => nCols + c);
  const styles = { ...draft.view.seriesStyles };
  extraCols.forEach((col, c) => { styles[nCols + c] = col.style as never; });
  return {
    ...draft,
    data: { ...base, time, values, labels: [...base.labels, ...extraCols.map((c) => c.label)], units: [...base.units, ...extraCols.map(() => "")] },
    view: { ...draft.view, yKeys: [...(draft.view.yKeys ?? base.labels.map((_, i) => i)), ...added], showLegend: true, seriesStyles: styles },
    errors: draft.errors,
  };
}
