// Small-angle scattering — the settings of a model fit: the model and, for each parameter, a start value
// (empty = chosen from the data) and a hold. A parameter the data cannot tell apart from another starts held.

import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { Select } from "../../primitives";
import type { SansModelState } from "./useSansModel";

export default function SansModelSettings({ m }: { m: SansModelState }) {
  if (m.loadError) return <div className="qzk-ds-meta" role="alert" style={{ color: "var(--warn)" }}>{m.loadError}</div>;
  if (m.models.length === 0) return <div className="qzk-helptext">Loading the models…</div>;
  const spec = m.spec;
  return (
    <>
      <label className="qzk-field-lbl">Model</label>
      <Select aria-label="Model" options={m.models.map((x) => ({ value: x.name, label: x.name.replace(/^SANS /, "") }))} value={m.name} onChange={(e) => m.setName(e.target.value)} />
      {spec && m.rows.length === spec.nParams && (
        <>
          {spec.note && <div className="qzk-helptext" style={{ marginTop: 6 }}>{spec.note}</div>}
          <table className="qzk-table" style={{ marginTop: 6, width: "100%" }} aria-label="Model parameters">
            <thead>
              <tr><th style={{ textAlign: "left" }}>parameter</th><th style={{ textAlign: "left" }}>start</th><th>hold</th></tr>
            </thead>
            <tbody>
              {spec.paramNames.map((n, k) => (
                <tr key={n}>
                  <td>{n}</td>
                  <td><NumberField aria-label={`Start value of ${n}`} value={m.rows[k]!.start} width={84} placeholder={m.rows[k]!.held ? String(spec.p0[k]) : "auto"} onChange={(v) => m.setRow(k, { start: v })} /></td>
                  <td style={{ textAlign: "center" }}><Checkbox ariaLabel={`Hold ${n}`} checked={m.rows[k]!.held} onChange={(v) => m.setRow(k, { held: v })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
