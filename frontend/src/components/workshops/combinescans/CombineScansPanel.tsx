// Combine scans window — view. One general window for any data: scans taken at
// different count times are joined into one curve with honest error bars, with
// background scans subtracted. The plot is the point, so it takes the room;
// the footprint block shows only for angle or Q data. Logic is in
// useCombineScans and lib/transformCombine.

import { useEffect, useRef, useState } from "react";

import { ownerWin } from "../../../lib/ownDocument";
import { footprintReady } from "../../../lib/transformCombine";
import { useApp } from "../../../store/useApp";
import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import SmallUPlot from "../SmallUPlot";
import CombineTable from "./CombineTable";
import { geometryDefaults } from "./combineModel";
import { combinePlot, seamPlot, seamSummary } from "./combinePlot";
import { useCombineScans } from "./useCombineScans";

const OVERLAP = [
  { value: "join", label: "Combine" },
  { value: "first", label: "Keep the earlier scan" },
  { value: "last", label: "Keep the later scan" },
  { value: "both", label: "Keep both" },
];
const XMODE = [{ value: "", label: "x is…" }, { value: "theta", label: "θ" }, { value: "two_theta", label: "2θ" }, { value: "q", label: "Q" }];

/** The plot takes the window's share of the screen it is in (its own window, when popped out). */
function usePlotHeight(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(280);
  useEffect(() => {
    // The frame can move into a window of its own without remounting this, so the window is asked on every look.
    const calc = (): void => {
      const el = ref.current;
      if (!el) return;
      const win = ownerWin(el);
      // Floating: a share of the screen. In a window of its own: all the room under the table, minus the ratio plot.
      const room = win.innerHeight - el.getBoundingClientRect().top - 150;
      setH(Math.round(win.opener ? Math.max(200, room) : Math.min(560, Math.max(200, win.innerHeight * 0.36))));
    };
    calc();
    const id = setInterval(calc, 400);
    return () => clearInterval(id);
  }, []);
  return [ref, h];
}

export default function CombineScansPanel() {
  const close = useApp((s) => s.setDatasetMathOpen);
  const datasets = useApp((s) => s.datasets);
  const m = useCombineScans();
  const [ref, plotH] = usePlotHeight();
  const [bars, setBars] = useState(false);
  const bgs = m.rows.filter((r) => r.role === "background");
  const first = datasets.find((d) => d.id === m.rows[0]?.id);
  const geo = geometryDefaults(first);
  const o = m.options;
  const cur = m.curves[m.shown]?.curve ?? null;
  const main = cur ? combinePlot(cur, "Intensity (counts/s)", m.xLabel, m.xUnit) : null;
  const seam = cur ? seamPlot(cur, m.xLabel, m.xUnit) : null;
  const attention = cur ? [...seamSummary(cur).filter((s) => s.flag).map((s) => s.text), ...m.notes] : [];
  const ready = m.fresh && !m.saving && m.curves.length > 0;
  const actions = (
    <div style={{ display: "flex", gap: 8, padding: "6px 10px", alignItems: "center" }}>
      <Button disabled={!ready} onClick={() => void m.save(false)}>Save as new data</Button>
      <Button disabled={!ready} onClick={() => void m.save(true)}>Send to Reflectometry</Button>
      {!m.fresh && !m.error && <span className="qzk-ds-meta" role="status">Updating…</span>}
    </div>
  );
  const num = (v: string, f: (n: number) => void): void => { if (v !== "" && Number.isFinite(Number(v))) f(Number(v)); };
  return (
    <ToolWindow id="combinescans" title="Combine scans" width={900} y={44} header={actions} onClose={() => close(false)} helpTopic="Combine scans">
      <div ref={ref} style={{ fontSize: 12 }}>
        <CombineTable rows={m.rows} datasets={datasets} curve={cur} setRow={m.setRow} />
        <div style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
          {m.columns.length > 1 && m.columns.map((c) => (
            <Checkbox key={c} checked={m.channels.includes(c)} onChange={(on) => m.setChannels(on ? m.columns.filter((x) => x === c || m.channels.includes(x)) : m.channels.filter((x) => x !== c))}
              title="Each column is joined on its own; they are never mixed">{c}</Checkbox>
          ))}
          <Select aria-label="Overlap" options={OVERLAP} value={o.overlap} onChange={(e) => m.setOptions({ overlap: e.target.value as typeof o.overlap })} />
          <Checkbox checked={o.normalize} onChange={(c) => m.setOptions({ normalize: c })} title="Divide by the plateau below the critical edge">Normalise to 1</Checkbox>
          <NumberField aria-label="Divide by" value={o.divideBy ?? ""} placeholder="direct beam" unit="cps" width={80} onChange={(v) => m.setOptions({ divideBy: v === "" || !(Number(v) > 0) ? null : Number(v) })} />
          <Checkbox checked={bars} onChange={setBars}>Error bars</Checkbox>
          {bgs.length > 0 && (
            <>
              <NumberField aria-label="Background factor" value={o.bgFactor} unit="× background" width={56} onChange={(v) => num(v, (n) => m.setOptions({ bgFactor: n }))} />
              <Checkbox checked={o.outsideBg === "hold"} onChange={(c) => m.setOptions({ outsideBg: c ? "hold" : "drop" })} title="Outside the background's range, use its end value instead of leaving those points out">Hold the end</Checkbox>
            </>
          )}
        </div>
        {geo.angular && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
            <Checkbox checked={o.footprint} onChange={(c) => m.setOptions({ footprint: c })} title="Divide by the part of the beam that lands on the sample, after the background is taken off">Footprint</Checkbox>
            {o.footprint && (
              <>
                <Select aria-label="x axis is" options={XMODE} value={o.xMode} onChange={(e) => m.setOptions({ xMode: e.target.value as typeof o.xMode })} />
                <NumberField aria-label="Beam width (mm)" value={o.beamWidth > 0 ? o.beamWidth : ""} placeholder="beam" unit="mm" width={60} onChange={(v) => m.setOptions({ beamWidth: v === "" ? 0 : Number(v) })} />
                <NumberField aria-label="Sample length (mm)" value={o.sampleLength > 0 ? o.sampleLength : ""} placeholder="sample" unit="mm" width={60} onChange={(v) => m.setOptions({ sampleLength: v === "" ? 0 : Number(v) })} />
                <Select aria-label="Beam profile" options={[{ value: "tophat", label: "Flat beam" }, { value: "gaussian", label: "Gaussian beam" }]} value={o.profile} onChange={(e) => m.setOptions({ profile: e.target.value as typeof o.profile })} />
                {o.xMode === "q" && <NumberField aria-label="Wavelength (Å)" value={o.wavelength ?? ""} placeholder="λ" unit="Å" width={60} onChange={(v) => m.setOptions({ wavelength: v === "" ? null : Number(v) })} />}
                {!footprintReady(o) && <span className="qzk-ds-meta" role="status" style={{ color: "var(--warn)" }}>Not applied yet. {m.missing}</span>}
              </>
            )}
          </div>
        )}
        {m.curves.length > 1 && (
          <div style={{ marginTop: 6 }}>
            <Select aria-label="Curve shown" options={m.curves.map((c, i) => ({ value: String(i), label: c.label }))} value={String(m.shown)} onChange={(e) => m.setShown(Number(e.target.value))} />
          </div>
        )}
        {m.error && <div role="alert" className="qzk-ds-meta" style={{ color: "var(--warn)", marginTop: 8 }}>{m.error}</div>}
        {attention.map((n) => <div key={n} role="status" className="qzk-ds-meta" style={{ color: "var(--warn)", marginTop: 4 }}>{n}</div>)}
        {main && (
          <div style={{ marginTop: 8, opacity: m.fresh ? 1 : 0.5 }} aria-busy={!m.fresh}>
            <SmallUPlot payload={main.payload} yLog label="Scans and the joined curve" height={plotH}
              {...(bars ? { errorBars: main.errorBars } : {})}
              looks={[...(cur?.scanCurves ?? []).map((_, i) => ({ index: i, width: 3 })), { index: 0, width: 1, ink: true }]} />
            {seam && <SmallUPlot payload={seam.payload} label="Ratio of each seam" height={96} compact refLines={[{ id: "seam-one", axis: "y", value: 1 }]} looks={seam.colours.map((c) => ({ index: c, width: 1 }))} />}
          </div>
        )}
      </div>
    </ToolWindow>
  );
}
