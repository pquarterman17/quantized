// Combine scans window — view. One general window for any data: scans taken at
// different count times are joined into one curve with honest error bars, with
// background scans subtracted. The footprint block shows only for angle or Q
// data. Logic is in useCombineScans and lib/transformCombine.

import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { useApp } from "../../../store/useApp";
import SmallUPlot from "../SmallUPlot";
import { combinePlot, seamSummary } from "./combinePlot";
import { fileTimeText, geometryDefaults, looksLikeBackground } from "./combineModel";
import { useCombineScans } from "./useCombineScans";

const OVERLAP = [
  { value: "join", label: "Join (pool shared points)" },
  { value: "first", label: "Keep the earlier scan" },
  { value: "last", label: "Keep the later scan" },
  { value: "both", label: "Keep both" },
];
const XMODE = [{ value: "theta", label: "θ" }, { value: "two_theta", label: "2θ" }, { value: "q", label: "Q" }];

export default function CombineScansPanel() {
  const close = useApp((s) => s.setDatasetMathOpen);
  const datasets = useApp((s) => s.datasets);
  const m = useCombineScans();
  const bgs = m.rows.filter((r) => r.role === "background");
  const first = datasets.find((d) => d.id === m.rows[0]?.id);
  const geo = geometryDefaults(first);
  const o = m.options;
  const seams = m.curve ? seamSummary(m.curve) : [];
  // Kept in view above the scrolling body, so a short window never hides them.
  const actions = (
    <div style={{ display: "flex", gap: 8, padding: "6px 10px" }}>
      <Button disabled={!m.curve || m.saving || m.busy} onClick={() => void m.save(false)}>Save as new data</Button>
      <Button disabled={!m.curve || m.saving || m.busy} onClick={() => void m.save(true)}>Send to Reflectometry</Button>
    </div>
  );
  return (
    <ToolWindow id="combinescans" title="Combine scans" width={560} y={44} header={actions} onClose={() => close(false)} helpTopic="Combine scans">
      <div className="qzk-ds-meta">Join scans taken at different count times and subtract background scans. The result is a new worksheet with error bars.</div>
      <table className="qzk-combine-rows" style={{ width: "100%", marginTop: 8, borderCollapse: "collapse" }}>
        <thead>
          <tr><th align="left">Dataset</th><th align="left">Use as</th><th align="left">Time (s)</th><th align="left">Scale</th><th align="left">Background</th></tr>
        </thead>
        <tbody>
          {m.rows.map((r) => {
            const d = datasets.find((x) => x.id === r.id);
            return (
              <tr key={r.id}>
                <td style={{ maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.name}>
                  {r.name}
                  {looksLikeBackground(r.name) && r.role === "scan" && <div className="qzk-ds-meta">Looks like a background.</div>}
                </td>
                <td>
                  <Select aria-label={`Use ${r.name} as`} options={[{ value: "scan", label: "Scan" }, { value: "background", label: "Background" }]}
                    value={r.role} onChange={(e) => m.setRow(r.id, { role: e.target.value as "scan" | "background" })} />
                </td>
                <td><NumberField aria-label={`Count time of ${r.name}`} value={r.exposure} placeholder={fileTimeText(d) || "enter"} width={64} onChange={(v) => m.setRow(r.id, { exposure: v })} /></td>
                <td>{r.role === "scan" ? <NumberField aria-label={`Scale of ${r.name}`} value={r.scale} placeholder="fit" width={64} onChange={(v) => m.setRow(r.id, { scale: v })} /> : null}</td>
                <td>
                  {r.role === "scan" && bgs.length > 0 ? (
                    <Select aria-label={`Background of ${r.name}`} value={r.bg}
                      options={[{ value: "none", label: "none" }, ...(bgs.length > 1 ? [{ value: "all", label: "all, averaged" }] : []), ...bgs.map((b) => ({ value: b.id, label: b.name }))]}
                      onChange={(e) => m.setRow(r.id, { bg: e.target.value })} />
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {bgs.length > 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
          <label className="qzk-field-lbl">Background factor</label>
          <NumberField aria-label="Background factor" value={o.bgFactor} width={64} onChange={(v) => Number.isFinite(Number(v)) && v !== "" && m.setOptions({ bgFactor: Number(v) })} />
          <Checkbox checked={o.outsideBg === "hold"} onChange={(c) => m.setOptions({ outsideBg: c ? "hold" : "drop" })} title="Outside the background's range, use its end value instead of leaving the points out">Hold the end value outside its range</Checkbox>
        </div>
      )}
      {geo.angular && (
        <div style={{ marginTop: 8 }}>
          <Checkbox checked={o.footprint} onChange={(c) => m.setOptions({ footprint: c })} title="Divide by the part of the beam that lands on the sample, after the background is taken off">Footprint correction</Checkbox>
          {o.footprint && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
              <Select aria-label="x axis is" options={XMODE} value={o.xMode} onChange={(e) => m.setOptions({ xMode: e.target.value as typeof o.xMode })} />
              <NumberField aria-label="Beam width (mm)" value={o.beamWidth} unit="mm beam" width={64} onChange={(v) => v !== "" && m.setOptions({ beamWidth: Number(v) })} />
              <NumberField aria-label="Sample length (mm)" value={o.sampleLength} unit="mm sample" width={64} onChange={(v) => v !== "" && m.setOptions({ sampleLength: Number(v) })} />
              <Select aria-label="Beam profile" options={[{ value: "tophat", label: "Top-hat beam" }, { value: "gaussian", label: "Gaussian beam" }]} value={o.profile} onChange={(e) => m.setOptions({ profile: e.target.value as typeof o.profile })} />
              {o.xMode === "q" && <NumberField aria-label="Wavelength (Å)" value={o.wavelength ?? ""} unit="Å" width={64} onChange={(v) => m.setOptions({ wavelength: v === "" ? null : Number(v) })} />}
            </div>
          )}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
        <label className="qzk-field-lbl">Overlap</label>
        <Select aria-label="Overlap" options={OVERLAP} value={o.overlap} onChange={(e) => m.setOptions({ overlap: e.target.value as typeof o.overlap })} />
        <Checkbox checked={o.normalize} onChange={(c) => m.setOptions({ normalize: c })} title="Divide by the plateau below the critical edge">Normalise to 1 on the plateau</Checkbox>
      </div>
      {m.error && <div role="alert" className="qzk-ds-meta" style={{ color: "var(--warn)", marginTop: 8 }}>{m.error}</div>}
      {m.curve && (
        <>
          <div style={{ marginTop: 8 }}>
            <SmallUPlot payload={combinePlot(m.curve, "Intensity (counts/s)", m.xLabel, m.xUnit)} yLog label="Scans and the joined curve" height={170}
              looks={[...m.curve.scanCurves.map((_, i) => ({ index: i, width: 3 })), { index: 0, width: 1, ink: true }]} />
          </div>
          <ul className="qzk-ds-meta" style={{ margin: "6px 0 0 16px", padding: 0 }}>
            <li>Reference scan: {m.curve.reference}. The scale error belongs to a whole scan; it is not added to each point.</li>
            {seams.map((s) => <li key={s.text} style={s.flag ? { color: "var(--warn)" } : undefined}>{s.text}.</li>)}
            {m.notes.map((n) => <li key={n}>{n}</li>)}
            {m.curve.plateau && <li>Plateau from {m.curve.plateau.lo.toPrecision(3)} to {m.curve.plateau.hi.toPrecision(3)} ({m.curve.plateau.n} points).</li>}
          </ul>
        </>
      )}
    </ToolWindow>
  );
}
