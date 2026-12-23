// Reflectometry workspace: one value of a data set (its scale, background, angle offset or sample broadening): a number and the
// mark that opens the value menu (SetValueMenu, drawn by the card under the line). Typing edits the value the data set shows: its
// group's, which is the shared one unless the menu made it separate. `compact` is the scale on a card's header line.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import type { SampleId, SetField, WsModel } from "./reflWsTypes";
import { ValueMark } from "./ValueMenu";
import { infoOf } from "./reflWsSetValues";
import { readSetSharing, setSetValue, setValueOf } from "../../../lib/reflWsSetSharing";
import { scaleFromFile } from "./reflWsScaleSeed";

const UNIT: Partial<Record<SetField, string>> = { theta_offset: "°", sample_broadening: "°" };

export default function SetValueRow({
  model,
  id,
  field,
  name,
  edit,
  open = false,
  onToggle,
  compact = false,
  disabled = false,
  note,
}: {
  model: WsModel;
  id: SampleId;
  field: SetField;
  /** The data set's name, for the accessible names. */
  name: string;
  edit: (fn: (m: WsModel) => WsModel) => void;
  /** The value menu under this line is open. */
  open?: boolean;
  onToggle?: () => void;
  compact?: boolean;
  disabled?: boolean;
  note?: string | null;
}) {
  const label = infoOf(field).label;
  const p = setValueOf(model, field, id);
  const state = readSetSharing(model, field).state;
  const full = `${name} ${label.toLowerCase()}`;
  const fromFile = field === "scale" && id === "S1" ? scaleFromFile(model) : null;
  return (
    <div className={`qzk-wsv-row${compact ? " qzk-wsv-compact" : ""}`} data-testid={`ws-set-${field}`}>
      <span className="qzk-wsv-lbl">
        {label}
        {UNIT[field] ? ` (${UNIT[field]})` : ""}
      </span>
      <BufferedNumberField
        className="qzk-ws-num"
        aria-label={full}
        value={Number(p.value.toPrecision(5))}
        required
        width={compact ? 70 : 84}
        disabled={disabled}
        title={String(p.value)}
        onValue={(v) => v !== undefined && edit((m) => setSetValue(m, field, id, { value: v }))}
      />
      <ValueMark label={full} state={state} open={open} onClick={() => onToggle?.()} />
      {(note ?? fromFile) && <span className="qzk-wsd-note" role="note">{note ?? fromFile}</span>}
    </div>
  );
}
