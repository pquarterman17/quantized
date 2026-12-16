// The floating readout chips for the interactive plot tools: cursor value list,
// region/measure hints, and the region-stats summary panel. Pure presentational
// (the live values are owned by PlotStage); extracted to keep PlotStage lean.

import { useEffect } from "react";

import { topXLeftOutNote, topXRefusal } from "../../lib/topXReasons";
import { useApp } from "../../store/useApp";
import { topForward } from "../../lib/axisTop";
import { topAtRange } from "../../lib/axisTopRange";
import { formatMeasurement, type Measurement } from "../../lib/measure";
import type { RegionStats } from "../../lib/regionStats";
import type { PlotTool } from "../../lib/uplotOpts";
import type { Readout } from "../../lib/uplotTools";
import PlotRowRangeChip from "./PlotRowRangeChip";

/** Compact number format for the stats panel; non-finite (e.g. std with n<2) → —. */
const fmtStat = (v: number): string => (Number.isFinite(v) ? v.toPrecision(4) : "—");

interface Props {
  tool: PlotTool;
  readout: Readout | null;
  measurement: Measurement | null;
  stats: RegionStats | null;
  /** The hovered point's worksheet row (1-based) and its label value, when a label column is set. */
  pointRow?: { row: number; label: string | null } | null;
  /** Curves flagged `topX` that the plot leaves out: named in the status line, never silent. */
  topLeftOut?: readonly number[];
}

/** The readouts, then the row-range chip (it draws only while the plot has a row range: it lives in this lazy chunk,
 *  which every plot mounts, so no eager line gates it). */
export default function PlotReadouts(props: Props) {
  const n = props.topLeftOut?.length ?? 0;
  const setStatus = useApp((s) => s.setStatus);
  const why = useApp((s) => (n ? topXRefusal(s) : null)); // a string: a stable snapshot
  useEffect(() => {
    if (n) setStatus(topXLeftOutNote(n, why));
  }, [n, why, setStatus]);
  return (
    <>
      <Readouts {...props} />
      <PlotRowRangeChip />
    </>
  );
}

function Readouts({ tool, readout, measurement, stats, pointRow }: Props) {
  const topSaved = useApp((s) => s.xFmt.top);
  const top = topSaved && readout?.xRange ? topAtRange(topSaved, readout.xRange[0], readout.xRange[1]) : topSaved; // a typed top range reads the range drawn
  // The keyboard cursor (usePlotKeyboard) reports through the same readout under any other tool.
  if (tool === "cursor" || (readout && tool !== "region" && tool !== "measure" && tool !== "stats")) {
    if (!readout) return null;
    return (
      <div className="qzk-glass qzk-readout">
        <div style={{ color: "var(--text-dim)" }}>{readout.onTop ? "top x" : "x"} = {readout.xText ?? readout.x.toPrecision(5)}</div>
        {top && !readout.onTop && Number.isFinite(topForward(top, readout.x)) && <div style={{ color: "var(--text-dim)" }}>{top.title || "top"} = {top.digits === undefined ? topForward(top, readout.x).toPrecision(5) : topForward(top, readout.x).toFixed(top.digits)}</div>}
        {pointRow && (
          <div style={{ display: "flex", gap: 6, justifyContent: "space-between", color: "var(--text-dim)" }}>
            <span>row {pointRow.row}</span>
            {pointRow.label !== null && <span>{pointRow.label}</span>}
          </div>
        )}
        {readout.rows.map((r, i) => (
          <div
            key={`${r.label}-${i}`}
            style={{ display: "flex", gap: 6, justifyContent: "space-between" }}
          >
            <span>{r.label || "y"}{r.axis && <span style={{ color: "var(--text-faint)" }}> &middot; {r.axis}</span>}</span>
            <span title={r.total === undefined ? undefined : "This series' own value, then the running stacked total"}>
              {r.text ?? r.y.toPrecision(5)}
              {r.total === undefined ? "" : ` (total ${r.total.toPrecision(5)})`}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (tool === "region") {
    return <div className="qzk-glass qzk-readout">Drag an x-range; drag a taller box to limit y too</div>;
  }

  if (tool === "measure") {
    return (
      <div className="qzk-glass qzk-readout">
        {measurement ? formatMeasurement(measurement) : "Drag between two points to measure"}
      </div>
    );
  }

  if (tool === "stats") {
    return (
      <div className="qzk-glass qzk-readout" style={{ maxHeight: 240, overflowY: "auto" }}>
        {stats ? (
          <>
            <div style={{ color: "var(--text-dim)" }}>
              x ∈ [{fmtStat(stats.xMin)}, {fmtStat(stats.xMax)}]
            </div>
            {stats.series.map((st, i) => (
              <div key={`${st.label}-${i}`} style={{ marginTop: 4 }}>
                <div style={{ color: "var(--text)" }}>
                  {st.label || "y"} · n={st.n}
                </div>
                <div style={{ display: "flex", gap: 8, color: "var(--text-dim)" }}>
                  <span>μ {fmtStat(st.mean)}</span>
                  <span>σ {fmtStat(st.std)}</span>
                  <span>med {fmtStat(st.median)}</span>
                </div>
                <div style={{ display: "flex", gap: 8, color: "var(--text-faint)" }}>
                  <span>min {fmtStat(st.min)}</span>
                  <span>max {fmtStat(st.max)}</span>
                </div>
              </div>
            ))}
          </>
        ) : (
          "Drag a range to summarize"
        )}
      </div>
    );
  }

  return null;
}
