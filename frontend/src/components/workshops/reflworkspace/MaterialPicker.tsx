// Reflectometry workspace: the material of the selected layer. Picking one
// gives the layer that material's SLD for the radiation; the layer table
// stays the place for every other number.

import type { SldPreset } from "../../../lib/types";
import type { WsModel } from "./reflWsTypes";
import { materialOf } from "./reflWsModelOps";

export default function MaterialPicker({ model, selectedId, presets, onPick }: { model: WsModel; selectedId: string | null; presets: SldPreset[]; onPick: (layerId: string, name: string) => void }) {
  const layer = model.layers.find((l) => l.id === selectedId);
  if (!layer || layer.graded) return null;
  const value = materialOf(layer, presets, model.radiation);
  return (
    <div className="qzk-wsm" aria-label="Material">
      <label className="qzk-field-lbl" htmlFor="ws-material">Material of {layer.name}</label>
      <select id="ws-material" className="qz-select" value={value} onChange={(e) => onPick(layer.id, e.target.value)}>
        <option value="">Custom values</option>
        {presets.map((p) => (
          <option key={p.name} value={p.name}>{p.name}</option>
        ))}
      </select>
    </div>
  );
}
