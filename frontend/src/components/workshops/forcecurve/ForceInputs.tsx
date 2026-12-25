// Force-curve window, inputs: which columns are Z and deflection, their units,
// and the two calibration numbers with where each came from.

import { Select } from "../../primitives";
import { NumberField } from "../../primitives/NumberField";
import { pickOptions } from "../analysisextras/columnPicks";
import { DEFL_UNITS, Z_UNITS } from "./forceGuess";
import type { Calibration } from "./forceRequest";
import type { ForceState } from "./useForceCurve";

/** The picker's units, plus the file's own when it is none of them. */
const opts = (xs: readonly string[], current: string) =>
  (xs.includes(current) ? xs : [...xs, current]).map((u) => ({ value: u, label: u }));

function CalField({ name, unit, cal, hint, onChange, disabled }: {
  name: string; unit: string; cal: Calibration; hint: string | null; onChange: (c: Calibration) => void; disabled?: boolean;
}) {
  return (
    <div>
      <label className="qzk-field-lbl">{name} ({unit})</label>
      <NumberField aria-label={name} value={cal.text} width={96} placeholder="not given" disabled={disabled}
        onChange={(text) => onChange({ text, source: "typed", from: "" })} />
      <div className="qzk-ds-meta" style={{ marginTop: 2 }}>
        {disabled ? "taken from the contact slope" : cal.text === "" ? "not given" : cal.source === "file" ? `from ${cal.from}` : "typed"}
        {cal.source === "typed" && hint && !disabled && (
          <> · <button type="button" className="qzk-link" onClick={() => onChange({ text: hint.split("|")[0]!, source: "file", from: hint.split("|")[1]! })}>use the file's value</button></>
        )}
      </div>
    </div>
  );
}

export default function ForceInputs({ g }: { g: ForceState }) {
  const cols = pickOptions(g.columns);
  const { s, set, picks, setPicks, header } = g;
  const hk = header?.spring_constant ? `${header.spring_constant.value}|${header.spring_constant.source}` : null;
  const hs = header?.sensitivity ? `${header.sensitivity.value}|${header.sensitivity.source}` : null;
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div>
          <label className="qzk-field-lbl">Z (piezo or sensor) column</label>
          <Select aria-label="Z column" options={cols} value={String(picks.z)} onChange={(e) => setPicks({ z: Number(e.target.value) })} />
        </div>
        <div>
          <label className="qzk-field-lbl">Z unit</label>
          <Select aria-label="Z unit" options={opts(Z_UNITS, s.zUnit)} value={s.zUnit} onChange={(e) => set({ zUnit: e.target.value })} />
        </div>
        <div>
          <label className="qzk-field-lbl">Deflection column</label>
          <Select aria-label="Deflection column" options={cols} value={String(picks.defl)} onChange={(e) => setPicks({ defl: Number(e.target.value) })} />
        </div>
        <div>
          <label className="qzk-field-lbl">Deflection unit</label>
          <Select aria-label="Deflection unit" options={opts(DEFL_UNITS, s.deflUnit)} value={s.deflUnit} onChange={(e) => set({ deflUnit: e.target.value })} />
        </div>
        <div>
          <label className="qzk-field-lbl">The curve is</label>
          <Select aria-label="Curve layout" value={picks.layout}
            options={[{ value: "trace", label: "one trace (Z turns)" }, { value: "columns", label: "a column per direction" }]}
            onChange={(e) => setPicks({ layout: e.target.value as "trace" | "columns", retract: e.target.value === "columns" ? picks.retract ?? 0 : null })} />
        </div>
        {picks.layout === "columns" ? (
          <div>
            <label className="qzk-field-lbl">Retract deflection column</label>
            <Select aria-label="Retract column" options={cols.filter((c) => c.value !== "-1")} value={String(picks.retract ?? 0)} onChange={(e) => setPicks({ retract: Number(e.target.value) })} />
          </div>
        ) : (
          <div>
            <label className="qzk-field-lbl">If Z never turns, it is the</label>
            <Select aria-label="Single sweep" value={s.singleRole} options={[{ value: "approach", label: "approach" }, { value: "retract", label: "retract" }]}
              onChange={(e) => set({ singleRole: e.target.value as "approach" | "retract" })} />
          </div>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
        <CalField name="Spring constant" unit="N/m" cal={s.spring} hint={hk} onChange={(c) => set({ spring: c })} />
        <CalField name="Deflection sensitivity" unit="nm/V" cal={s.sens} hint={hs} disabled={s.sensFromContact} onChange={(c) => set({ sens: c })} />
      </div>
      {(header?.notes ?? []).map((n) => <div key={n} className="qzk-ds-meta" style={{ marginTop: 6 }}>{n}</div>)}
      <label style={{ display: "flex", gap: 6, marginTop: 8, alignItems: "center" }}>
        <input type="checkbox" checked={s.sensFromContact} onChange={(e) => set({ sensFromContact: e.target.checked })} />
        <span>Get the sensitivity from the contact slope (hard sample only)</span>
      </label>
    </>
  );
}
