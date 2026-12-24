// Plot details > Fill and bars > "Draw as histogram" (item 53, S43): the series bins its OWN Y column on explicit edges and
// draws edge-to-edge bars (`SeriesStyle.hist`, `lib/histSeries.ts`; the export is `calc/figure_hist.py` on the one rule in
// `calc/hist_bins.py`). Until now only an Origin import wrote it. Here: width, begin, end, height, the closed side and the last
// bin. A value outside begin..end refuses the series (the status line says so), so the reason is shown here too, as you type.
// Edited over the popup's draft like every curve tab; Apply commits it with the rest.
// A histogram shares a plot only with other histograms on one begin, end, width and last-bin rule (`histSeries.histReasons`), so with
// several curves plotted "Draw all plotted curves as histograms" (ticked) turns them all on over their pooled range, and a typed begin,
// end, width or last bin goes to every plotted histogram. Unticked, ticking this curve alone is refused here with that reason rather
// than applied: it would draw nothing.

import { useMemo, useState, type ReactNode } from "react";

import { effectiveChannels } from "../../../../lib/plotdata";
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

/** The spec a histogram starts from: the range of `values` (the plotted columns together, as overlaid histograms must share one) over
 *  about sqrt(n) bins of the longest, so no value is outside. */
export function defaultHist(values: readonly number[], rows = values.length): HistBins {
  const v = values.filter(Number.isFinite);
  if (!v.length) return { begin: 0, end: 1, width: 0.1, closed: "left", lastBin: "full", norm: "count" };
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  if (hi === lo) return { begin: lo - 0.5, end: lo + 0.5, width: 1, closed: "left", lastBin: "full", norm: "count" };
  const width = Number(((hi - lo) / Math.max(1, Math.ceil(Math.sqrt(rows)))).toPrecision(6));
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

const SHARED = ["begin", "end", "width", "lastBin"] as const;
const WHY_NOT_ALONE = "A histogram shares a graph only with other histograms: tick \"Draw all plotted curves as histograms\", or make the other curves histograms first";

export default function HistogramBlock({ channel, style, setSeriesStyle }: Pick<CurveTabProps, "channel" | "style" | "setSeriesStyle">) {
  const values = useApp((s) => s.datasets.find((d) => d.id === s.activeId)?.data.values);
  const active = useApp((s) => s.datasets.find((d) => d.id === s.activeId)?.data);
  const yKeys = useApp((s) => s.yKeys);
  const xKey = useApp((s) => s.xKey);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const roles = useApp((s) => s.datasets.find((d) => d.id === s.activeId)?.channelRoles);
  const stored = useApp((s) => s.seriesStyles);
  const plotted = useMemo(() => (active ? effectiveChannels(active, yKeys, xKey, roles, seriesOrder) : [channel]), [active, yKeys, xKey, roles, seriesOrder, channel]);
  const columnOf = (k: number) => (values ? values.map((r) => r[k]) : []);
  const column = useMemo(() => (values ? values.map((r) => r[channel]) : []), [values, channel]);
  const others = plotted.filter((k) => k !== channel);
  const missing = others.filter((k) => !stored[k]?.hist); // the other plotted curves that are no histogram yet
  const [all, setAll] = useState(true);
  const [refused, setRefused] = useState<string | null>(null);
  const h = style.hist;
  const turnOn = () => {
    if (others.length && !all && missing.length) return setRefused(WHY_NOT_ALONE);
    setRefused(null);
    const members = others.length && all ? plotted : [channel];
    const spec = defaultHist(members.flatMap(columnOf), Math.max(...members.map((k) => columnOf(k).length)));
    // one shared range for them all; each keeps the height and closed side it had
    for (const k of members) setSeriesStyle(k, { hist: { ...spec, norm: stored[k]?.hist?.norm ?? spec.norm, closed: stored[k]?.hist?.closed ?? spec.closed } });
  };
  const turnOff = () => {
    setRefused(null);
    for (const k of others.length && all ? plotted : [channel]) setSeriesStyle(k, { hist: undefined });
  };
  const set = (patch: Partial<HistBins>) => {
    if (!h) return;
    // begin, end, width and the last-bin rule are one value for every plotted histogram; height and side are the curve's own
    const shared = SHARED.some((key) => key in patch);
    const targets = !shared ? [channel] : others.length && all ? plotted : [channel, ...others.filter((k) => stored[k]?.hist)];
    for (const k of targets) setSeriesStyle(k, { hist: { ...(k === channel ? h : stored[k]?.hist ?? h), ...patch } });
  };
  const outside = h ? outsideReason(column, h) : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
      <Checkbox
        checked={!!h} title="Bin this series' own Y values and draw the counts as bars (every series on the graph must then be a histogram)"
        onChange={(on) => (on ? turnOn() : turnOff())}
      >
        Draw as histogram
      </Checkbox>
      {others.length > 0 && (
        <Checkbox checked={all} onChange={setAll} title="Every plotted curve becomes a histogram on one shared begin, end, width and last bin; unticked, only this curve changes">
          Draw all plotted curves as histograms
        </Checkbox>
      )}
      {refused && <span role="alert" style={{ fontSize: 10, color: "var(--danger, #d33)" }}>{refused}</span>}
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
          {outside && <span role="note" style={{ fontSize: 10, color: "var(--danger, #d33)" }}>{outside}: not drawn</span>}
        </div>
      )}
    </div>
  );
}
