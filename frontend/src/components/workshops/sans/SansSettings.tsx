// Small-angle scattering — the settings of the chosen analysis (view over useSans).

import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { Select } from "../../primitives";
import { qLabel } from "./sansInput";
import type { BackgroundMode, DerivedKind, GuinierForm, SansState } from "./useSans";

const FORMS: { value: GuinierForm; label: string }[] = [
  { value: "sphere", label: "Sphere (ln I against Q²)" },
  { value: "rod", label: "Rod, cross-section (ln Q·I against Q²)" },
  { value: "disc", label: "Flat sheet, thickness (ln Q²·I against Q²)" },
];

const KINDS: { value: DerivedKind; label: string }[] = [
  { value: "kratky", label: "Kratky: Q²·I against Q" },
  { value: "porod", label: "Porod: I·Q⁴ against Q" },
  { value: "zimm", label: "Zimm: 1/I against Q²" },
  { value: "guinier", label: "Guinier: ln I against Q²" },
  { value: "kratky_dimensionless", label: "Dimensionless Kratky (needs Rg and I(0))" },
];

const BACKGROUNDS: { value: BackgroundMode; label: string }[] = [
  { value: "fit", label: "Fit a flat background" },
  { value: "zero", label: "No background (B = 0)" },
  { value: "hold", label: "Hold at a value" },
];

export default function SansSettings({ s }: { s: SansState }) {
  const q = qLabel(s.qUnit);
  return (
    <div style={{ marginTop: 8 }}>
      {s.mode === "guinier" && (
        <>
          <label className="qzk-field-lbl">Form</label>
          <Select aria-label="Guinier form" options={FORMS} value={s.form} onChange={(e) => s.setForm(e.target.value as GuinierForm)} />
          <div style={{ marginTop: 6 }}>
            <Checkbox checked={s.auto} onChange={s.setAuto}>
              Choose the range automatically (below the Q·Rg limit, straight, no low-Q upturn)
            </Checkbox>
          </div>
        </>
      )}
      {s.mode === "power" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <label className="qzk-field-lbl">Exponent n, empty to fit (4 = Porod)</label>
            <NumberField aria-label="Exponent held" value={s.nFixed} width={84} placeholder="fit" onChange={s.setNFixed} />
          </div>
          <div>
            <label className="qzk-field-lbl">Background B</label>
            <Select aria-label="Background" options={BACKGROUNDS} value={s.bgMode} onChange={(e) => s.setBgMode(e.target.value as BackgroundMode)} />
          </div>
          {s.bgMode !== "zero" && (
            <div>
              <label className="qzk-field-lbl">{s.bgMode === "hold" ? "Held value of B" : "Start value of B"}</label>
              <NumberField aria-label="Background value" value={s.bgValue} width={84} placeholder="0" onChange={s.setBgValue} />
            </div>
          )}
        </div>
      )}
      {s.mode === "derived" && (
        <>
          <label className="qzk-field-lbl">Plot</label>
          <Select aria-label="Derived plot" options={KINDS} value={s.kind} onChange={(e) => s.setKind(e.target.value as DerivedKind)} />
          {s.kind === "kratky_dimensionless" && (
            <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
              <div>
                <label className="qzk-field-lbl">Rg</label>
                <NumberField aria-label="Rg" value={s.rg} width={84} onChange={s.setRg} />
              </div>
              <div>
                <label className="qzk-field-lbl">I(0)</label>
                <NumberField aria-label="I(0)" value={s.i0} width={84} onChange={s.setI0} />
              </div>
            </div>
          )}
        </>
      )}
      <div style={{ display: "flex", gap: 10, marginTop: 8, alignItems: "flex-end" }}>
        <div>
          <label className="qzk-field-lbl">{`Q from (${q})`}</label>
          <NumberField aria-label="Q minimum" value={s.qMin} width={84} placeholder="all" onChange={s.setQMin} />
        </div>
        <div>
          <label className="qzk-field-lbl">{`to (${q})`}</label>
          <NumberField aria-label="Q maximum" value={s.qMax} width={84} placeholder="all" onChange={s.setQMax} />
        </div>
      </div>
    </div>
  );
}
