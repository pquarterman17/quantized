// Reflectometry workspace: one value of a data set (its scale, background, angle offset or sample broadening): a plain number
// field and today's free/fixed dot. This is the ONE place the value menu (Fixed / one value for all data / separate for each
// data set / in groups, with its limits) drops in: `menu` is drawn after the dot.
//
// Typing edits the value the data set shows: its own when it has one, else the shared one. A data set only gets a value of its
// own on purpose (the small "own" button here, or the menu), never by typing.

import type { ReactNode } from "react";

import BufferedNumberField from "../../primitives/BufferedNumberField";
import type { SampleId, SetField, WsModel } from "./reflWsTypes";
import FitToggle from "./FitToggle";
import { hasOwn, infoOf, patchSetValue, setOwn, shownValue } from "./reflWsSetValues";
import { scaleFromFile } from "./reflWsScaleSeed";

const UNIT: Partial<Record<SetField, string>> = { theta_offset: "°", sample_broadening: "°" };

export default function SetValueRow({
  model,
  id,
  field,
  name,
  edit,
  menu,
  disabled = false,
  note,
}: {
  model: WsModel;
  id: SampleId;
  field: SetField;
  /** The data set's name, for the accessible names. */
  name: string;
  edit: (fn: (m: WsModel) => WsModel) => void;
  /** The value menu, when it is there. */
  menu?: ReactNode;
  disabled?: boolean;
  note?: string | null;
}) {
  const label = infoOf(field).label;
  const p = shownValue(model, id, field);
  const own = hasOwn(model, id, field);
  const full = `${name} ${label.toLowerCase()}`;
  const fromFile = field === "scale" && !own ? scaleFromFile(model) : null;
  return (
    <div className="qzk-wsv-row" data-testid={`ws-set-${field}`}>
      <span className="qzk-wsv-lbl">
        {label}
        {UNIT[field] ? ` (${UNIT[field]})` : ""}
      </span>
      <BufferedNumberField
        className="qzk-ws-num"
        aria-label={full}
        value={p.value}
        required
        width={84}
        disabled={disabled}
        title={String(p.value)}
        onValue={(v) => v !== undefined && edit((m) => patchSetValue(m, id, field, { value: v }))}
      />
      <FitToggle label={full} vary={p.vary} onToggle={() => edit((m) => patchSetValue(m, id, field, { vary: !p.vary }))} />
      {id !== "S1" && (
        <button
          type="button"
          className="qzk-wsv-own"
          aria-pressed={own}
          aria-label={`${full} separate`}
          title={own ? "This data set has its own value. Click to follow the shared one." : "This data set follows the shared value. Click to give it its own."}
          onClick={() => edit((m) => setOwn(m, id, field, !own))}
        >
          {own ? "own" : "shared"}
        </button>
      )}
      {menu}
      {(note ?? fromFile) && <span className="qzk-wsd-note" role="note">{note ?? fromFile}</span>}
    </div>
  );
}
