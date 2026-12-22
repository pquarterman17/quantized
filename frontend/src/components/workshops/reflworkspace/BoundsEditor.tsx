// Model pane: the min and max of every fitted value of the selected layer. A
// blank box means the default bound for that value. Sits under the table, so
// nothing floats over it.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import type { WsParam } from "./reflWsTypes";
import { FIELD_LABEL, FIELD_UNIT, fromShown, toShown } from "./modelPaneView";
import type { LayerField, SampleId, WsLayer } from "./reflWsTypes";

export default function BoundsEditor({
  layer,
  fields,
  samples,
  onBound,
}: {
  layer: WsLayer;
  fields: LayerField[];
  samples: SampleId[];
  onBound: (id: string, field: LayerField, sample: SampleId, bound: "min" | "max", v: number | null) => void;
}) {
  const rows: { field: LayerField; sample: SampleId }[] = [];
  for (const f of fields) {
    if (layer[f]?.vary) rows.push({ field: f, sample: "S1" });
    for (const s of samples) if (layer.perSample[s]?.[f]?.vary) rows.push({ field: f, sample: s });
  }
  return (
    <div className="qzk-ws-bounds" role="group" aria-label={`Bounds for ${layer.name}`}>
      <span className="qzk-ds-meta">Bounds of {layer.name}</span>
      {rows.length === 0 && <span className="qzk-ds-meta qzk-ws-empty">Nothing is fitted in this layer.</span>}
      {rows.map(({ field, sample }) => {
        const p = (sample === "S1" ? layer[field] : layer.perSample[sample]![field]) as WsParam;
        const name = `${sample === "S1" ? "" : `${sample} `}${layer.name} ${FIELD_LABEL[field]}`;
        return (
          <div key={`${sample}-${field}`} className="qzk-ws-bound-row">
            <span className="qzk-ws-bound-name">
              {sample === "S1" ? "" : `${sample} `}
              {FIELD_LABEL[field]} <span className="qzk-ds-meta">({FIELD_UNIT[field]})</span>
            </span>
            <BufferedNumberField
              className="qzk-ws-num"
              aria-label={`${name} minimum`}
              placeholder="min"
              width={64}
              value={p.min === null ? undefined : toShown(field, p.min)}
              onValue={(v) => onBound(layer.id, field, sample, "min", v === undefined ? null : fromShown(field, v))}
            />
            <BufferedNumberField
              className="qzk-ws-num"
              aria-label={`${name} maximum`}
              placeholder="max"
              width={64}
              value={p.max === null ? undefined : toShown(field, p.max)}
              onValue={(v) => onBound(layer.id, field, sample, "max", v === undefined ? null : fromShown(field, v))}
            />
          </div>
        );
      })}
    </div>
  );
}
