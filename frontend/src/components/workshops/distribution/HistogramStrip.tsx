// Distribution platform (#52) — the histogram itself: DOM bars (height ∝
// count) with an optional SVG fit-curve overlay (item 6b) and bar brushing
// (item 6c). A plain mousedown+mouseup on one bar (no intervening
// mouseenter) brushes that single bin; dragging across bars extends the
// brush to the hovered range on release; shift-click/-drag extends from the
// last anchor. All bin→row math is pure (lib/distribution, lib/distpdf) —
// this component only turns DOM mouse events into (i0, i1, shiftKey) calls.
// The plot is framed by a count axis and a value axis (ticks from
// lib/niceTicks, both titled) so bins and counts can be read off it.

import { useEffect, useState } from "react";

import { fmtNum } from "../../../lib/format";
import { pdfOverlayPoints } from "../../../lib/distpdf";
import { niceTicks } from "../../../lib/niceTicks";
import type { HistBins } from "./useDistribution";
import { listenEachWindow } from "../../../lib/focusedDoc";

export interface HistogramStripProps {
  hist: HistBins;
  fitCurve: { x: number[]; y: number[] } | null;
  brushedBins: [number, number] | null;
  onBrush: (i0: number, i1: number, shiftKey: boolean) => void;
  /** Value-axis title: the profiled column and its unit. */
  xTitle?: string;
}

/** Room left of the bars for the count axis; the box strip below indents by
 *  the same amount so the two stay on one value scale. */
export const HIST_GUTTER = 44;
const PLOT_H = 96;

const tickText = (v: number): string =>
  v !== 0 && (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3) ? v.toExponential(1) : String(Number(v.toPrecision(6)));

const axisText = {
  color: "var(--text-dim)",
  fontFamily: "var(--font-mono)",
  fontSize: "var(--type-nano)",
  lineHeight: 1,
  whiteSpace: "nowrap",
} as const;

export default function HistogramStrip({ hist, fitCurve, brushedBins, onBrush, xTitle = "Value" }: HistogramStripProps) {
  const [dragAnchor, setDragAnchor] = useState<number | null>(null);
  const [dragEnd, setDragEnd] = useState<number | null>(null);

  useEffect(() => {
    if (dragAnchor == null) return;
    const finish = (e: MouseEvent) => {
      onBrush(dragAnchor, dragEnd ?? dragAnchor, e.shiftKey);
      setDragAnchor(null);
      setDragEnd(null);
    };
    return listenEachWindow("mouseup", finish); // the tool may be in a window of its own
  }, [dragAnchor, dragEnd, onBrush]);

  const tallest = Math.max(1, ...hist.counts);
  const domain = { lo: hist.edges[0], hi: hist.edges[hist.edges.length - 1] };
  const n = hist.counts.reduce((s, c) => s + c, 0);
  const binWidth = hist.counts.length > 0 ? (domain.hi - domain.lo) / hist.counts.length : 0;
  // The axis holds the fitted curve's peak too, or it would be cut flat at the tallest bar. A curve
  // that diverges at an end (shape < 1) is held at twice the tallest bar.
  const peak = fitCurve ? Math.max(0, ...fitCurve.y.filter(Number.isFinite)) * n * binWidth : 0;
  const maxCount = Math.max(tallest, Math.min(peak, 2 * tallest));
  const points = fitCurve ? pdfOverlayPoints(fitCurve, domain, binWidth, n, maxCount) : "";

  const span = domain.hi - domain.lo;
  const yTicks = niceTicks(0, maxCount, 4).filter(Number.isInteger);
  const xTicks = span > 0 ? niceTicks(domain.lo, domain.hi, 4) : [domain.lo];

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: "flex" }}>
        <div role="group" aria-label="count axis" style={{ ...axisText, width: HIST_GUTTER, flexShrink: 0, position: "relative", height: PLOT_H }}>
          <span style={{ position: "absolute", left: 0, top: "50%", transform: "translate(-50%, -50%) rotate(-90deg)", transformOrigin: "center", marginLeft: 6 }}>
            Count
          </span>
          {yTicks.map((t) => (
            <span key={t} style={{ position: "absolute", right: 0, bottom: `${(t / maxCount) * 100}%`, transform: "translateY(50%)", display: "flex", alignItems: "center", gap: 2 }}>
              <span data-tick>{t}</span>
              <span aria-hidden style={{ width: 3, height: 1, background: "var(--border)" }} />
            </span>
          ))}
        </div>
        <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
          <div
            className="qzk-hist"
            aria-label="histogram"
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: 1,
              height: PLOT_H,
              padding: "0 2px",
              borderBottom: "1px solid var(--border)",
              borderLeft: "1px solid var(--border)",
            }}
          >
            {hist.counts.map((c, i) => {
              const brushed =
                brushedBins != null && i >= brushedBins[0] && i <= brushedBins[1];
              return (
                <div
                  key={i}
                  className="qzk-hist-bar"
                  title={`[${fmtNum(hist.edges[i])}, ${fmtNum(hist.edges[i + 1])}): ${c}${brushed ? " · selected" : ""}`}
                  onMouseDown={() => setDragAnchor(i)}
                  onMouseEnter={() => {
                    if (dragAnchor != null) setDragEnd(i);
                  }}
                  style={{
                    flex: 1,
                    height: `${(c / maxCount) * 100}%`,
                    minHeight: c > 0 ? 1 : 0,
                    background: brushed ? "var(--accent)" : "var(--series-1, var(--accent))",
                  }}
                />
              );
            })}
          </div>
          {points && (
            <svg
              aria-label="distribution fit overlay"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              style={{ position: "absolute", inset: 0, height: PLOT_H, width: "100%", pointerEvents: "none" }}
            >
              <polyline
                points={points}
                fill="none"
                stroke="var(--series-2, var(--danger))"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          )}
        </div>
      </div>
      <div role="group" aria-label="value axis" style={{ ...axisText, position: "relative", height: 16, marginLeft: HIST_GUTTER }}>
        {xTicks.map((t) => {
          const pct = span > 0 ? ((t - domain.lo) / span) * 100 : 50;
          // Labels at either end hang inward so they never leave the plot.
          const shift = pct < 8 ? 0 : pct > 92 ? -100 : -50;
          return (
            <span key={t} style={{ position: "absolute", left: `${pct}%`, top: 0 }}>
              <span aria-hidden style={{ position: "absolute", left: 0, top: 0, width: 1, height: 3, background: "var(--border)" }} />
              <span data-tick style={{ position: "absolute", top: 5, transform: `translateX(${shift}%)` }}>{tickText(t)}</span>
            </span>
          );
        })}
      </div>
      <div style={{ ...axisText, textAlign: "center", marginLeft: HIST_GUTTER, marginTop: 2, whiteSpace: "normal" }}>{xTitle}</div>
      {hist.note && <p className="qzk-ds-meta" style={{ margin: "2px 0 0", marginLeft: HIST_GUTTER }}>{hist.note}</p>}
    </div>
  );
}
