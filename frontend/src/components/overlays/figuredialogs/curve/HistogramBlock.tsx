// Plot details > Fill and bars > "Draw as histogram" (item 53, S43): the series bins its OWN Y column on explicit edges and
// draws edge-to-edge bars (`SeriesStyle.hist`, `lib/histSeries.ts`; the export is `calc/figure_hist.py` on the one rule in
// `calc/hist_bins.py`). Until now only an Origin import wrote it. Here: width, begin, end, height, the closed side and the last
// bin. A value outside begin..end refuses the series (the status line says so), so the reason is shown here too, as you type.
// Edited over the popup's draft like every curve tab; Apply commits it with the rest.

import { useMemo, type ReactNode } from "react";

import type { HistBins } from "../../../../lib/seriesStyleTypes";
import { useApp } from "../../../../store/useApp";
import { Select } from "../../../primitives";
import { Checkbox } from "../../../primitives/Checkbox";
import type { CurveTabProps } from "./curveTabProps";
import HistField from "./HistField";

const NORMS = [{ value: "count", label: "Count" }, { value: "probability", label: "Probability" }, { value: "density", label: "Density" }];
const LAST = [
  { value: "full", label: "full width" }, { value: "clip", label: "ends at end" }, { value: "whole", label: "whole bins only" },
];

/** The spec a histogram starts from: the column's own range over about sqrt(n) bins, so no value is outside. */
export function defaultHist(values: readonly number[]): HistBins {
  const v = values.filter(Number.isFinite);
  if (!v.length) return { begin: 0, end: 1, width: 0.1, closed: "left", lastBin: "full", norm: "count" };
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  if (hi === lo) return { begin: lo - 0.5, end: lo + 0.5, width: 1, closed: "left", lastBin: "full", norm: "count" };
  const width = Number(((hi - lo) / Math.max(1, Math.ceil(Math.sqrt(v.length)))).toPrecision(6));
  return { begin: lo, end: hi, width, closed: "left", lastBin: "full", norm: "count" };
}

const MAX_BINS = 2000; // as `calc/hist_bins` and the stage's histogram (`statplots_hist_opts.MAX_BINS`)
const widthRefusal = (w: number, h: HistBins): string | null => {
  if (!(w > 0)) return "the bin width must be greater than 0";
  const n = Math.ceil(Math.round(((h.end - h.begin) / w) * 1e9) / 1e9);
  return n > MAX_BINS ? `a width of ${w} makes ${n} bins; at most ${MAX_BINS}` : null;
};

/** The one reason a spec refuses a column (`histSeries.histCounts`, which the plot applies): a value outside the first and last edge. */
function outsideReason(values: readonly number[], h: HistBins): string | null {
  const ratio = Math.round(((h.end - h.begin) / h.width) * 1e9) / 1e9;
  const n = Math.max(1, h.lastBin === "whole" ? Math.floor(ratio) : Math.ceil(ratio));
  const last = h.lastBin === "clip" ? h.end : h.begin + h.width * n;
  const out = values.filter((v) => Number.isFinite(v) && (v < h.begin || v > last)).length;
  return out ? `${out} value${out === 1 ? "" : "s"} outside the bins (${h.begin} to ${last})` : null;
}

function Row({ label, title, children }: { label: string; title?: string; children: ReactNode }) {
  return (
    <label title={title} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
      {label}
      {children}
    </label>
  );
}

export default function HistogramBlock({ channel, style, setSeriesStyle }: Pick<CurveTabProps, "channel" | "style" | "setSeriesStyle">) {
  const values = useApp((s) => s.datasets.find((d) => d.id === s.activeId)?.data.values);
  const column = useMemo(() => (values ? values.map((r) => r[channel]) : []), [values, channel]);
  // a histogram shares a plot only with other histograms (`histSeries.histReasons`): name the series that keep it from being drawn
  const blockers = useApp((s) => (s.yKeys ?? []).filter((k) => k !== channel && !s.seriesStyles[k]?.hist).length);
  const h = style.hist;
  const set = (patch: Partial<HistBins>) => h && setSeriesStyle(channel, { hist: { ...h, ...patch } });
  const refused = h ? outsideReason(column, h) : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
      <Checkbox
        checked={!!h} title="Bin this series' own Y values and draw the counts as bars (every series on the plot must then be a histogram)"
        onChange={(on) => setSeriesStyle(channel, { hist: on ? defaultHist(column) : undefined })}
      >
        Draw as histogram
      </Checkbox>
      {h && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Row label="width" title="The bin width (above 0; at most 2000 bins)">
            <HistField value={h.width} label="histogram series bin width" refusal={(w) => widthRefusal(w, h)} onValue={(width) => set({ width })} />
          </Row>
          <Row label="begin" title="The left edge of the first bin">
            <HistField value={h.begin} label="histogram series begin" refusal={(n) => (n >= h.end ? "the begin must be below the end" : null)} onValue={(begin) => set({ begin })} />
          </Row>
          <Row label="end" title="Where the bins end">
            <HistField value={h.end} label="histogram series end" refusal={(n) => (n <= h.begin ? "the end must be above the begin" : null)} onValue={(end) => set({ end })} />
          </Row>
          <Row label="height" title="What a bar's height is">
            <Select options={NORMS} value={h.norm ?? "count"} aria-label="histogram series height" onChange={(e) => set({ norm: e.target.value as HistBins["norm"] })} />
          </Row>
          <Row label="closed" title="Which side of a bin owns a value on its edge">
            <Select
              options={[{ value: "left", label: "left [a, b)" }, { value: "right", label: "right (a, b]" }]} value={h.closed}
              aria-label="histogram series closed side" onChange={(e) => set({ closed: e.target.value === "right" ? "right" : "left" })}
            />
          </Row>
          <Row label="last bin" title="When the range is not a whole number of widths">
            <Select options={LAST} value={h.lastBin} aria-label="histogram series last bin" onChange={(e) => set({ lastBin: e.target.value as HistBins["lastBin"] })} />
          </Row>
          {refused && <span role="note" style={{ fontSize: 10, color: "var(--danger, #d33)" }}>{refused}: not drawn</span>}
          {blockers > 0 && (
            <span role="note" style={{ fontSize: 10, color: "var(--text-faint)" }}>
              Not drawn until the other {blockers === 1 ? "series on this plot is" : `${blockers} series on this plot are`} a histogram too, on the same begin, end and width.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
