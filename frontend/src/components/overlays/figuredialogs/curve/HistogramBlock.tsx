// Plot details > Fill and bars > "Draw as histogram" (item 53, S43): the series bins its OWN Y column on explicit edges and
// draws edge-to-edge bars (`SeriesStyle.hist`, `lib/histSeries.ts`; the export is `calc/figure_hist.py` on the one rule in
// `calc/hist_bins.py`). Until now only an Origin import wrote it. Here: width, begin, end, height, the closed side and the last
// bin. A value outside begin..end refuses the series (the status line says so), so the reason is shown here too, as you type.
// Edited over the popup's draft like every curve tab; Apply commits it with the rest.

import { useMemo, type ReactNode } from "react";

import { histCounts } from "../../../../lib/histSeries";
import type { HistBins } from "../../../../lib/seriesStyleTypes";
import { beginRefusal, endRefusal, widthRefusal } from "../../../../lib/statHistOpts";
import { useApp } from "../../../../store/useApp";
import { Select } from "../../../primitives";
import { Checkbox } from "../../../primitives/Checkbox";
import StatOptionField from "../../../Stage/StatOptionField";
import type { CurveTabProps } from "./curveTabProps";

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
  const others = useApp((s) => (s.yKeys?.length ?? 0) > 1);
  const h = style.hist;
  const set = (patch: Partial<HistBins>) => h && setSeriesStyle(channel, { hist: { ...h, ...patch } });
  const got = h ? histCounts(column, h) : null;
  const refused = typeof got === "string" ? got : null;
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
            <StatOptionField value={h.width} required label="histogram series bin width" refusal={(w) => widthRefusal(w, h.begin, h.end)} onValue={(width) => width !== undefined && set({ width })} />
          </Row>
          <Row label="begin" title="The left edge of the first bin">
            <StatOptionField value={h.begin} required label="histogram series begin" refusal={(n) => beginRefusal(n, h.end)} onValue={(begin) => begin !== undefined && set({ begin })} />
          </Row>
          <Row label="end" title="Where the bins end">
            <StatOptionField value={h.end} required label="histogram series end" refusal={(n) => endRefusal(n, h.begin)} onValue={(end) => end !== undefined && set({ end })} />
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
          {others && <span role="note" style={{ fontSize: 10, color: "var(--text-faint)" }}>Every other series on this plot must be a histogram on the same begin, end and width.</span>}
        </div>
      )}
    </div>
  );
}
