// One value of the sample table: the number (the magnetic SLD in the chosen unit), after a fit the error under it with "at limit"
// or "not determined", and the mark that opens the value menu.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { errorText, exactShown, freshFit, shownValue, storedValue, type FitCell } from "./reflWsCells";
import { OUTSIDE_RULE } from "./reflWsLimits";
import { PARAM_CELL_WIDTH } from "./modelPaneView";
import { TiedMark } from "./FitToggle";
import { ValueMark } from "./ValueMenu";
import type { MagUnit } from "../../../lib/reflMagUnit";
import type { LayerField, WsParam } from "./reflWsTypes";
import type { ShareState } from "./reflWsSharing";

export default function ValueCell({
  field,
  label,
  param,
  state,
  fit,
  unit,
  open,
  tied,
  unset = false,
  outside = false,
  onValue,
  onMark,
}: {
  field: LayerField;
  label: string;
  param: WsParam;
  state: ShareState;
  fit?: FitCell;
  unit: MagUnit;
  open: boolean;
  /** A constraint the user wrote sets this value. */
  tied?: string;
  /** A dead layer nobody has declared: it shows 0 in a muted face, and nothing is sent until a value is typed. */
  unset?: boolean;
  /** A limit nobody moved leaves this value outside its limits: marked, with what the fit does about it. */
  outside?: boolean;
  onValue: (stored: number) => void;
  onMark: () => void;
}) {
  const f = freshFit(fit, param.value);
  // "at limit 300": the limit is named, so a default nobody typed is never a hidden stop.
  const note = f ? (f.notDetermined ? "not determined" : f.atLimit ? (f.limit !== undefined ? `at limit ${Number(exactShown(field, f.limit, unit).toPrecision(5))}` : "at limit") : null) : null;
  return (
    <span className={`qzk-ws-cell qzk-ws-vcell${unset ? " qzk-ws-unset" : ""}${outside ? " qzk-ws-outside" : ""}`} data-outside={outside ? "true" : undefined} title={unset ? "Not set: no dead layer is sent until you type a value" : outside ? OUTSIDE_RULE : undefined}>
      <span className="qzk-ws-vline">
        <BufferedNumberField
          className="qzk-ws-num"
          aria-label={label}
          value={shownValue(field, param.value, unit)}
          title={String(exactShown(field, param.value, unit))}
          width={PARAM_CELL_WIDTH}
          required
          onValue={(v) => v !== undefined && onValue(storedValue(field, v, unit))}
        />
        {tied !== undefined ? <TiedMark label={label} expr={tied} /> : <ValueMark label={label} state={state} open={open} onClick={onMark} />}
      </span>
      {f && (f.stderr !== null || note) && (
        <span className="qzk-ws-verr" data-warn={note ? "true" : undefined}>
          {note ?? errorText(field, f.stderr as number, unit)}
          {note && f.stderr !== null && ` ${errorText(field, f.stderr, unit)}`}
        </span>
      )}
    </span>
  );
}
