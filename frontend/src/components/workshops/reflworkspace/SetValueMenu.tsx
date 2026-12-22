// Reflectometry workspace: the value menu of one of a data set's own values (scale, background, angle offset, sample broadening):
// Fixed / Fit, one value for all data / Fit, separate for each data set / Fit, in groups, and the limits. The same menu as the
// layer table's (ValueMenu); only where the cells live differs (reflWsSetSharing).

import { useState } from "react";

import { applySetSharing, readSetSharing, setSetLimits, setValueOf } from "../../../lib/reflWsSetSharing";
import ValueMenu from "./ValueMenu";
import { setInfos } from "./reflWsCells";
import { infoOf } from "./reflWsSetValues";
import type { SampleId, SetField, WsModel } from "./reflWsTypes";

export default function SetValueMenu({
  model,
  field,
  id,
  names,
  edit,
}: {
  model: WsModel;
  field: SetField;
  /** The data set whose line the menu is under (its group's value supplies the limits). */
  id: SampleId;
  /** The library files' names, for naming data sets that carry the default label. */
  names: ReadonlyMap<string, string>;
  edit: (fn: (m: WsModel) => WsModel) => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const p = setValueOf(model, field, id);
  return (
    <ValueMenu
      label={`${model.samples.find((s) => s.id === id)?.label ?? ""} ${infoOf(field).label.toLowerCase()}`.trim()}
      sharing={readSetSharing(model, field)}
      sets={setInfos(model, names)}
      limits={{ min: p.min, max: p.max, show: (v) => v, store: (v) => v }}
      message={message}
      onChoose={(c) => {
        const r = applySetSharing(model, field, c);
        if ("refused" in r) setMessage(r.refused);
        else {
          setMessage(null);
          edit(() => r);
        }
      }}
      onLimits={(l) => edit((m) => setSetLimits(m, field, l))}
    />
  );
}
