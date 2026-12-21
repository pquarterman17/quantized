// Reflectivity fit — the option "Mixture of two stacks (areas that do not interfere)", OFF by default.
// The measured curve is then a sum of two curves weighted by the share of the beam footprint each
// stack covers (a film that leaves some substrate bare, magnetic domains). The second stack is edited
// here like the first; its parameters and the share (`mix.fraction`) join the table below.

import { useState } from "react";

import { Checkbox } from "../../primitives/Checkbox";
import { Select } from "../../primitives";
import type { SldPreset } from "../../../lib/types";
import FitSlabsLoad from "./FitSlabsLoad";
import LayerTable from "./LayerTable";
import type { MixtureStart } from "./reflMixture";
import type { ReflMixtureState } from "./useReflMixture";
import type { ModelLayer, Radiation } from "./useReflectivity";

const START_OPTIONS = [
  { value: "bare", label: "bare substrate" },
  { value: "copy", label: "a copy of the first stack" },
];

export default function FitMixtureOption({
  mixture,
  first,
  presets,
  radiation,
  disabled,
}: {
  mixture: ReflMixtureState;
  first: ModelLayer[];
  presets: SldPreset[];
  radiation: Radiation;
  disabled: boolean;
}) {
  const [start, setStart] = useState<MixtureStart>("bare");
  return (
    <div style={{ marginTop: 10 }}>
      <Checkbox
        checked={mixture.on}
        disabled={disabled}
        onChange={(c) => mixture.setOn(c, first, start)}
        title="The two stacks cover different parts of the beam footprint and do not interfere: their reflectivities add, weighted by the share of the area each covers."
      >
        Mixture of two stacks (areas that do not interfere)
      </Checkbox>
      {!mixture.on && (
        <label className="qzk-ds-meta" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
          Second stack starts as
          <Select aria-label="second stack starts as" options={START_OPTIONS} value={start} onChange={(e) => setStart(e.target.value as MixtureStart)} />
        </label>
      )}
      {mixture.on && (
        <div style={{ marginTop: 6 }}>
          <div className="qzk-field-lbl">Second stack</div>
          <FitSlabsLoad label="Load second stack from refl1d slabs" disabled={disabled} onLoad={mixture.loadLayers} />
          <LayerTable
            layers={mixture.layers}
            presets={presets}
            radiation={radiation}
            onUpdate={mixture.updateLayer}
            onRemove={mixture.removeLayer}
            allowGraded={false}
          />
          <button type="button" className="qzk-ds-meta" style={{ marginTop: 4 }} onClick={mixture.addLayer} disabled={disabled}>
            + Add layer to the second stack
          </button>
          <div className="qzk-helptext" style={{ marginTop: 6, color: "var(--text-faint)" }}>
            The second stack covers the share <code>mix.fraction</code> of the beam footprint and the first stack the rest.
            Parameters starting with <code>B.</code> belong to the second stack; its substrate and incident medium are tied to the
            first stack&apos;s until you change the tie. The second stack takes flat layers only: graded layers are not offered here, and a graded layer of the first stack is copied as a flat layer.
          </div>
        </div>
      )}
    </div>
  );
}
