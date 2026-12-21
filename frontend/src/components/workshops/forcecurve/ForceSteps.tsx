// Force-curve window, steps: each step's setting, overridable. Blank or "auto"
// means the tool works it out and says how in the results.

import { Select } from "../../primitives";
import { NumberField } from "../../primitives/NumberField";
import type { ForceState } from "./useForceCurve";

type Opt = { value: string; label: string };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", marginTop: 8 }}><span className="qzk-field-lbl" style={{ minWidth: 92 }}>{label}</span>{children}</div>;
}

export default function ForceSteps({ g }: { g: ForceState }) {
  const { s, set } = g;
  const sel = (aria: string, value: string, options: Opt[], onChange: (v: string) => void) => (
    <Select aria-label={aria} value={value} options={options} onChange={(e) => onChange(e.target.value)} />
  );
  return (
    <details style={{ marginTop: 10 }}>
      <summary><strong>Steps you can override</strong></summary>
      {g.s.layout === "trace" && (
        <Row label="Turn at row">
          <NumberField aria-label="Turn row" value={s.turnRow} width={76} placeholder="auto" onChange={(v) => set({ turnRow: v })} />
        </Row>
      )}
      <Row label="Z direction">
        {sel("Z direction", s.zDirection, [{ value: "auto", label: "work it out" }, { value: "toward", label: "Z grows toward the sample" }, { value: "away", label: "Z grows away from the sample" }], (v) => set({ zDirection: v as typeof s.zDirection }))}
      </Row>
      <Row label="Baseline">
        {sel("Baseline", s.baseline, [{ value: "auto", label: "straight line, found automatically" }, { value: "window", label: "straight line on a Z range" }, { value: "off", label: "none (deflection as measured)" }], (v) => set({ baseline: v as typeof s.baseline }))}
        {s.baseline === "auto" && sel("Baseline wave", s.baselineWave, [{ value: "auto", label: "fit a sine wave when the line fails" }, { value: "off", label: "straight line only" }], (v) => set({ baselineWave: v as typeof s.baselineWave }))}
        {s.baseline === "window" && <>
          <NumberField aria-label="Baseline from Z" value={s.baseFrom} width={76} placeholder="Z from" onChange={(v) => set({ baseFrom: v })} />
          <NumberField aria-label="Baseline to Z" value={s.baseTo} width={76} placeholder="Z to" onChange={(v) => set({ baseTo: v })} />
        </>}
      </Row>
      <Row label="Contact point">
        {sel("Contact method", s.contact, [{ value: "crossing", label: "baseline crossing" }, { value: "line", label: "line through the rise (hard sample)" }, { value: "fit", label: "Hertz or Sneddon fit" }, { value: "typed", label: "typed Z" }], (v) => set({ contact: v as typeof s.contact, ...(v === "fit" && s.model === "none" ? { model: "hertz" as const } : {}) }))}
        {s.contact === "typed" && <NumberField aria-label="Contact Z" value={s.contactZ} width={76} placeholder="Z (nm)" onChange={(v) => set({ contactZ: v })} />}
      </Row>
      <Row label="Soft contact">
        {sel("Contact model", s.model, [{ value: "none", label: "no modulus" }, { value: "hertz", label: "Hertz, sphere" }, { value: "dmt", label: "DMT, sphere with adhesion" }, { value: "sneddon", label: "Sneddon, cone" }], (v) => set({ model: v as typeof s.model }))}
        {s.model !== "none" && <>
          {s.model === "hertz" || s.model === "dmt"
            ? <NumberField aria-label="Tip radius (nm)" value={s.radius} width={84} placeholder="radius nm" onChange={(v) => set({ radius: v })} />
            : <NumberField aria-label="Cone half-angle (degrees)" value={s.angle} width={84} placeholder="half-angle °" onChange={(v) => set({ angle: v })} />}
          <NumberField aria-label="Poisson's ratio" value={s.poisson} width={84} placeholder="Poisson" onChange={(v) => set({ poisson: v })} />
          <NumberField aria-label="Deepest indentation (nm)" value={s.maxIndent} width={96} placeholder="max depth nm" onChange={(v) => set({ maxIndent: v })} />
        </>}
      </Row>
      {s.model !== "none" && <div className="qzk-helptext">Tip radius, angle and Poisson's ratio are yours to give; none is assumed.</div>}
    </details>
  );
}
