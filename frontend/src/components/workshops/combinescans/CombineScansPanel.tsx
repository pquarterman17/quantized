// Combine scans window — view. One general window for any data: scans taken at
// different count times are joined into one curve with honest error bars, with
// background scans subtracted. The plot is the point, so it takes the room;
// the footprint block shows only for angle or Q data. Logic is in
// useCombineScans and lib/transformCombine.

import { useEffect, useRef, useState } from "react";

import { observeResize, ownerDoc, ownerWin } from "../../../lib/ownDocument";
import { usePopOut } from "../../../store/popouts";
import { footprintReady } from "../../../lib/transformCombine";
import { useApp } from "../../../store/useApp";
import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import HelpButton from "../../primitives/HelpButton";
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
const Y_BAND = 64;
const PAD = 12;
const XMODE = [{ value: "", label: "x is…" }, { value: "theta", label: "θ" }, { value: "two_theta", label: "2θ" }, { value: "q", label: "Q" }];

/** The plot takes the window's share of the screen it is in (its own window, when popped out). */
function usePlotHeight(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(280);
  // The frame moves into (or back from) a window of its own: look again, in the window it is in now.
  const out = usePopOut("combinescans");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const win = ownerWin(el);
    const calc = (): void => {
      // Floating: a share of the screen. In a window of its own: all the room under the table, minus the ratio plot.
      const room = win.innerHeight - el.getBoundingClientRect().top - 150;
      setH(Math.round(out ? Math.max(200, room) : Math.min(560, Math.max(200, win.innerHeight * 0.3))));
    };
    calc();
    return observeResize(ownerDoc(el).body, calc);
  }, [out]);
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
  const main = cur ? combinePlot(cur, m.curves[m.shown].yTitle, m.xLabel, m.xUnit, m.curves.filter((_, i) => i !== m.shown), m.curves[m.shown].label) : null;
  const seam = cur ? seamPlot(cur, m.xLabel, m.xUnit) : null;
  // The seam plot and the main plot share their left and right edges and their x range: a bad seam is found above its place.
  const xr = cur ? ([Math.min(...cur.x, ...cur.scanCurves.flatMap((c) => c.x)), Math.max(...cur.x, ...cur.scanCurves.flatMap((c) => c.x))] as const) : undefined;
  const attention = cur ? [...seamSummary(cur).filter((s) => s.flag).map((s) => s.text), ...m.notes] : [];
  const divideOn = o.divideBy != null && o.divideBy > 0;
  const ready = m.fresh && !m.saving && m.curves.length > 0;
  const actions = (
    <div style={{ display: "flex", gap: 8, padding: "6px 10px", alignItems: "center" }}>
      <Button disabled={!ready} onClick={() => void m.save(false)}>Save as new data</Button>
      <Button disabled={!ready} onClick={() => void m.save(true)}>Send to Reflectometry</Button>
      {!m.fresh && !m.error && <span className="qzk-ds-meta" role="status">Updating…</span>}
    </div>
  );
  return (
    <ToolWindow id="combinescans" title="Combine scans" width={900} y={44} header={actions} onClose={() => close(false)} helpTopic="Combine scans">
      <div ref={ref} style={{ fontSize: 12 }}>
        <CombineTable rows={m.rows} datasets={datasets} curve={cur} setRow={m.setRow} />
        <div style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
          {m.columns.length > 1 && m.columns.map((c) => (
            <Checkbox key={c} checked={m.channels.includes(c)} onChange={(on) => m.setChannels(on ? m.columns.filter((x) => x === c || m.channels.includes(x)) : m.channels.filter((x) => x !== c))}
              title="Each column is joined on its own; they are never mixed">{c}</Checkbox>
          ))}
          {m.channels.length > 1 && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Checkbox checked={o.sharedScale === true} onChange={(on) => m.setOptions({ sharedScale: on })} title="Beam, slits and monitor of a scan are the same for every cross section">One scale for all cross sections</Checkbox>
              <HelpButton topic="One scale for all cross sections" label="one scale for all cross sections" />
            </span>
          )}
          <label className="qzk-field-lbl">Overlap</label>
          <Select aria-label="Overlap" options={OVERLAP} value={o.overlap} onChange={(e) => m.setOptions({ overlap: e.target.value as typeof o.overlap })} />
          <Checkbox checked={o.normalize} disabled={divideOn} onChange={(c) => m.setOptions({ normalize: c })} title="Divide by the plateau below the critical edge">Normalise to 1</Checkbox>
          <label className="qzk-field-lbl" title="Divides the curve by the direct beam, so it becomes reflectivity.">Direct beam</label>
          <NumberField aria-label="Direct beam" title="Divides the curve by the direct beam, so it becomes reflectivity." disabled={o.normalize} value={m.typed.directBeam} unit="cps" width={80} onChange={(v) => m.setTyped({ directBeam: v })} />
          <Checkbox checked={bars} onChange={setBars}>Error bars</Checkbox>
          {bgs.length > 0 && (
            <>
              <label className="qzk-field-lbl">Background x</label>
              <NumberField aria-label="Background factor" value={m.typed.bgFactor} width={56} onChange={(v) => m.setTyped({ bgFactor: v })} />
              <Checkbox checked={o.outsideBg === "hold"} onChange={(c) => m.setOptions({ outsideBg: c ? "hold" : "drop" })} title="Outside the background's range, use its end value instead of leaving those points out">Extend background</Checkbox>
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
            <SmallUPlot payload={main.payload} yLog label="Scans and the joined curve" height={plotH} compact bareX={!!seam} xRange={xr} yAxisSize={Y_BAND} rightPad={PAD}
              {...(bars ? { errorBars: main.errorBars } : {})}
              looks={[...(cur?.scanCurves ?? []).map((_, i) => ({ index: i, width: 3 })), { index: 0, width: 1, ink: true }, ...m.curves.filter((_, i) => i !== m.shown).map(() => ({ index: 0, width: 1, ink: true, dash: true }))]} />
            {seam && <SmallUPlot payload={seam.payload} label="Ratio of each seam" height={96} compact xRange={xr} yAxisSize={Y_BAND} rightPad={PAD} refLines={[{ id: "seam-one", axis: "y", value: 1 }]} looks={seam.colours.map((c) => ({ index: c, width: 1 }))} />}
          </div>
        )}
      </div>
    </ToolWindow>
  );
}
