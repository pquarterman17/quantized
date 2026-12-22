// Model pane: the layer table. One row per layer (ambient first, substrate
// last); the S1 value columns, then one group of columns per further sample.
// A sample cell is blank while it matches S1. Stateless apart from which graded
// rows are open.

import { useState } from "react";

import BoundsEditor from "./BoundsEditor";
import LayerRow, { type RowEdits } from "./LayerRow";
import { FIELD_LABEL, FIELD_UNIT, visibleFields, type RowBadges } from "./modelPaneView";
import { showsAngle } from "./reflWsAngle";
import type { SampleId, WsModel } from "./reflWsTypes";

export default function LayerTable({
  model,
  polarized,
  selectedLayerId,
  badges,
  edits,
  onBounds,
  allowGraded = true,
  label = "Layers",
}: {
  model: WsModel;
  polarized: boolean;
  selectedLayerId: string | null;
  badges: RowBadges;
  edits: RowEdits;
  allowGraded?: boolean;
  label?: string;
  onBounds: (id: string, field: Parameters<RowEdits["vary"]>[1], sample: SampleId, bound: "min" | "max", v: number | null) => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const fields = visibleFields(polarized, showsAngle(model));
  const extra = model.samples.map((s) => s.id).filter((id) => id !== "S1");
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const selected = model.layers.find((l) => l.id === selectedLayerId) ?? null;

  return (
    <>
      <div className="qzk-ws-tablewrap">
      <table className="qzk-ws-table" aria-label={label}>
        <thead>
          {extra.length > 0 && (
            <tr>
              <th />
              <th colSpan={fields.length} scope="colgroup">S1</th>
              {extra.map((s) => (
                <th key={s} colSpan={fields.length} scope="colgroup" className="qzk-ws-sample">
                  {model.samples.find((x) => x.id === s)?.label ?? s}
                </th>
              ))}
              <th />
            </tr>
          )}
          <tr>
            <th scope="col">Layer</th>
            {[...Array(1 + extra.length)].flatMap((_, g) =>
              fields.map((f) => (
                <th key={`${g}-${f}`} scope="col" className={g > 0 ? "qzk-ws-sample" : undefined}>
                  {FIELD_LABEL[f]}
                  {FIELD_UNIT[f].includes("⁻") ? <span className="qzk-ds-meta"> (10⁻⁶)</span> : f === "mangle" ? <span className="qzk-ds-meta"> (deg)</span> : null}
                </th>
              )),
            )}
            <th />
          </tr>
        </thead>
        <tbody>
          {model.layers.map((layer, i) => (
            <LayerRow
              key={layer.id}
              layer={layer}
              index={i}
              count={model.layers.length}
              fields={fields}
              extraSamples={extra}
              selected={layer.id === selectedLayerId}
              badges={badges[layer.id] ?? []}
              open={open.has(layer.id)}
              onToggleOpen={toggle}
              edits={edits}
              allowGraded={allowGraded}
            />
          ))}
        </tbody>
      </table>
      </div>
      {selected && (
        <BoundsEditor layer={selected} fields={fields} samples={extra} onBound={onBounds} />
      )}
    </>
  );
}
