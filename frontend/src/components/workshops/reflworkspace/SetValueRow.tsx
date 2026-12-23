// Reflectometry workspace: one value of a data set (its scale, background, angle offset or sample broadening): a number and the
// box that says whether the fit moves it (its line, SetValueLine, is drawn by the card under this one once it is ticked). Typing edits the value the data set shows: its
// group's, which is the shared one unless the menu made it separate. `compact` is the scale on a card's header line.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import type { SampleId, SetField, WsModel } from "./reflWsTypes";
import { FitBox } from "./FitToggle";
import { infoOf } from "./reflWsSetValues";
import { readSetSharing, setSetFree, setSetValue, setValueOf } from "../../../lib/reflWsSetSharing";
import { offsetFromMap } from "./reflWsOffsetSeed";
import { scaleFromFile } from "./reflWsScaleSeed";

const UNIT: Partial<Record<SetField, string>> = { theta_offset: "°", sample_broadening: "°" };

export default function SetValueRow({
  model,
  id,
  field,
  name,
  edit,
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
  compact?: boolean;
  disabled?: boolean;
  note?: string | null;
}) {
  const label = infoOf(field).label;
  const p = setValueOf(model, field, id);
  const sharing = readSetSharing(model, field);
  const full = `${name} ${label.toLowerCase()}`;
  const fromFile = id !== "S1" ? null : field === "scale" ? scaleFromFile(model) : field === "theta_offset" ? offsetFromMap(model) : null;
  return (
    <div className={`qzk-wsv-row${compact ? " qzk-wsv-compact" : ""}`} data-testid={`ws-set-${field}`}>
      <span className="qzk-wsv-lbl">
        {label}
        {UNIT[field] ? ` (${UNIT[field]})` : ""}
      </span>
      <FitBox label={full} checked={sharing.free} mixed={sharing.free && !sharing.allFree} onToggle={() => edit((m) => setSetFree(m, field, !sharing.free))} />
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
      {(note ?? fromFile) && <span className="qzk-wsd-note" role="note">{note ?? fromFile}</span>}
    </div>
  );
}
