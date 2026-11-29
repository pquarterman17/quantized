// Map stack fit: the optional weighting. Off by default (the fit is unweighted);
// when on, each ticked map gets the map that holds its errors.

import { Select } from "../../primitives";
import type { MapStackFitState } from "./useMapStackFit";

const faint = { color: "var(--text-faint)" } as const;

export default function WeightRows({ m }: { m: MapStackFitState }) {
  const on = m.form.weighting !== "none";
  return (
    <div style={{ marginTop: 8 }}>
      <label className="qzk-field-lbl">Weighting</label>
      <Select
        aria-label="Weighting"
        options={[
          { value: "none", label: "None (unweighted)" },
          { value: "sigma", label: "Error maps (1-sigma, weight 1/σ²)" },
          { value: "inv_var", label: "Weight maps (used as given)" },
        ]}
        value={m.form.weighting}
        onChange={(e) => m.setForm({ weighting: e.target.value as typeof m.form.weighting })}
      />
      {on && (
        <>
          <div className="qzk-helptext" style={{ marginTop: 4, ...faint }}>
            Pick, for each ticked map, the map holding its {m.form.weighting === "sigma" ? "errors" : "weights"} (same grid). A map named like the layer plus _err, _sigma or d is picked for you when it is the only one; change any pick. A pixel whose error is missing, zero or negative fails and is counted.
          </div>
          {m.layers.map((d) => (
            <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }} title={d.name}>{d.name}{m.pairedByName.has(d.id) && m.errorOf(d.id) ? " (paired by name)" : ""}</span>
              <Select
                aria-label={`Error map for ${d.name}`}
                options={[{ value: "", label: "(none)" }, ...m.errorChoices.map((c) => ({ value: c.id, label: c.name }))]}
                value={m.errorOf(d.id)}
                onChange={(e) => m.setErrorOf(d.id, e.target.value)}
              />
            </div>
          ))}
        </>
      )}
    </div>
  );
}
