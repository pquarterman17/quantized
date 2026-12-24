// Waterfall workshop — a draggable ToolWindow that stacks one channel across the
// chosen datasets and exports a consolidated CSV with or without the offset baked
// in. Renders its own uPlot (reuses buildOpts via a synthesized PlotPayload).

import { useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import { LINEAR_PATHS, POINTS_PATHS } from "../../../lib/uplotPaths";
import "uplot/dist/uPlot.min.css";

import { useWaterfall } from "./useWaterfall";
import type { PlotPayload } from "../../../lib/plotdata";
import { buildOpts } from "../../../lib/uplotOpts";
import { useApp } from "../../../store/useApp";
import { lazyRegion } from "../../../lib/lazyRegion";
import ToolWindow from "../../overlays/ToolWindow";
import { observeResize } from "../../../lib/ownDocument";
import { mountUPlot } from "../../../lib/mountUPlot";

const Waterfall3dSection = lazyRegion(() => import("./Waterfall3dSection"), "3-D waterfall");

export default function WaterfallView() {
  const close = useApp((s) => s.setWaterfallOpen);
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const w = useWaterfall();
  const [show3d, setShow3d] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);

  const canPlot = w.count >= 1 && !!w.channel && w.aligned.x.length > 0;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !canPlot) {
      plotRef.current?.destroy();
      plotRef.current = null;
      return;
    }
    plotRef.current?.destroy();
    const payload: PlotPayload = {
      data: [w.aligned.x, ...w.aligned.ys] as uPlot.AlignedData,
      series: w.traceLabels.map((label) => ({ label, unit: "" })),
      xLabel: w.xLabel, // the sheets' own X name and unit, not "x"
      xUnit: "",
    };
    const width = host.clientWidth || 380;
    const height = host.clientHeight || 280;
    const opts = buildOpts(payload, {
      width,
      height,
      yScale: w.logY ? "log" : "linear",
      xScale: "linear",
      showGrid: true,
      tool: "zoom",
      onReadout: () => {},
      linearPaths: LINEAR_PATHS,
      pointsPaths: POINTS_PATHS,
      xReversed: w.xReversed,
    });
    plotRef.current = mountUPlot(opts, payload.data, host);
    const ro = observeResize(host, () =>
      plotRef.current?.setSize({ width: host.clientWidth || width, height: host.clientHeight || height }),
    );
    return () => {
      ro();
      plotRef.current?.destroy();
      plotRef.current = null;
    };
  }, [w.aligned, w.traceLabels, w.logY, w.xLabel, w.xReversed, theme, accent, canPlot]);

  return (
    <ToolWindow id="waterfall" title="Waterfall data export" y={80} width={460} dockable onClose={() => close(false)}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="qzk-helptext">
          Export the stacked data (CSV or 3-D); to draw a waterfall on the graph, use Plot, Layout, Waterfall.
        </div>

        {/* Included datasets */}
        <div className="qzk-wf-list">
          {w.datasets.map((d) => (
            <label key={d.id} className="qz-check" title={d.blocked ? `${d.name}: ${d.blocked}, so it is not stacked` : d.name}>
              <input
                type="checkbox"
                checked={d.included}
                disabled={d.blocked !== null}
                onChange={(e) => w.setIncluded(d.id, e.target.checked)}
              />
              <span className="qzk-wf-name">{d.name}{d.blocked ? ` (${d.blocked}; not stacked)` : ""}</span>
            </label>
          ))}
        </div>

        {/* Controls */}
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <label className="qzk-field">
            <span>Channel</span>
            <select
              className="qz-select"
              value={w.channel}
              onChange={(e) => w.setChannel(e.target.value)}
              disabled={w.channels.length === 0}
            >
              {w.channels.length === 0 && <option value="">— no shared channel —</option>}
              {w.channels.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="qzk-field">
            <span>Offset</span>
            <select
              className="qz-select"
              value={w.mode}
              onChange={(e) => w.setMode(e.target.value as "add" | "mul")}
            >
              <option value="add">Additive (+)</option>
              <option value="mul">Multiplicative (×, for log)</option>
            </select>
          </label>
        </div>

        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <label className="qz-check">
            <input type="checkbox" checked={w.autoSpace} onChange={(e) => w.setAutoSpace(e.target.checked)} />
            Auto spacing
          </label>
          <label className="qzk-field">
            <span>Spacing</span>
            <input
              className="qz-input"
              type="number"
              style={{ width: 90 }}
              value={w.autoSpace ? Number(w.spacing.toPrecision(4)) : w.manualSpacing}
              disabled={w.autoSpace}
              onChange={(e) => w.setManualSpacing(Number(e.target.value))}
            />
          </label>
          <label className="qz-check">
            <input type="checkbox" checked={w.reverse} onChange={(e) => w.setReverse(e.target.checked)} />
            Reverse
          </label>
          <label className="qz-check">
            <input type="checkbox" checked={w.logY} onChange={(e) => w.setLogY(e.target.checked)} />
            Log Y
          </label>
        </div>

        {/* Plot */}
        {canPlot ? (
          <div ref={hostRef} style={{ width: "100%", height: 280 }} />
        ) : (
          <div className="qzk-ds-meta" style={{ height: 280, display: "grid", placeItems: "center" }}>
            {w.count === 0
              ? "Include at least one dataset"
              : w.channels.length === 0
                ? w.noChannelNote || "The included datasets share no common channel"
                : "Nothing to plot"}
          </div>
        )}

        {/* Export */}
        <div style={{ display: "flex", gap: 8 }}>
          <button className="qz-btn" disabled={!canPlot} onClick={() => void w.exportCSV(true)}>
            Export CSV (with offset)
          </button>
          <button className="qz-btn" disabled={!canPlot} onClick={() => void w.exportCSV(false)}>
            Export CSV (raw)
          </button>
          <button className="qz-btn" disabled={!canPlot} aria-expanded={show3d} onClick={() => setShow3d((v) => !v)}>
            3-D waterfall…
          </button>
        </div>
        {show3d && canPlot && <Waterfall3dSection series={w.series} channel={w.channel} xLabel={w.xLabel} zLabel={w.zLabel} />}
      </div>
    </ToolWindow>
  );
}
