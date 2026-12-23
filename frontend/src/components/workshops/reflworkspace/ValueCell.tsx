// One value of the sample table: the box that says whether the fit moves it, the number (the magnetic SLD in the chosen unit), and
// after a fit the error under it with "at limit 300" or "not determined". A value shared differently from "the same for all" is drawn
// in its data set's colour: the only sharing sign in the compact table (the full story is on hover, and the choice is on the line
// under the selected layer).

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { errorText, exactShown, freshFit, shownValue, storedValue, type FitCell } from "./reflWsCells";
import { OUTSIDE_RULE } from "./reflWsLimits";
import { PARAM_CELL_WIDTH } from "./modelPaneView";
import { FitBox, TiedMark } from "./FitToggle";
import type { MagUnit } from "../../../lib/reflMagUnit";
import type { LayerField, WsParam } from "./reflWsTypes";

export default function ValueCell({
  field,
  label,
  param,
  fitted,
  mixed = false,
  fit,
  unit,
  tied,
  unset = false,
  outside = false,
  colour,
  scopeTip,
  onValue,
  onFit,
}: {
  field: LayerField;
  label: string;
  param: WsParam;
  /** The fit moves it (some group's value, when `mixed`). */
  fitted: boolean;
  mixed?: boolean;
  fit?: FitCell;
  unit: MagUnit;
  /** A constraint the user wrote sets this value. */
  tied?: string;
  /** A dead layer nobody has declared: it shows 0 in a muted face, and nothing is sent until a value is typed. */
  unset?: boolean;
  /** A limit nobody moved leaves this value outside its limits: marked, with what the fit does about it. */
  outside?: boolean;
  /** The shown data set's colour, when its value is its own or its group's (not the same for all). */
  colour?: string;
  /** What that colour means, for hover. */
  scopeTip?: string;
  onValue: (stored: number) => void;
  onFit: () => void;
}) {
  const f = freshFit(fit, param.value);
  // "at limit 300": the limit is named, so a default nobody typed is never a hidden stop.
  const note = f ? (f.notDetermined ? "not determined" : f.atLimit ? (f.limit !== undefined ? `at limit ${Number(exactShown(field, f.limit, unit).toPrecision(5))}` : "at limit") : null) : null;
  return (
    <span className={`qzk-ws-cell qzk-ws-vcell${unset ? " qzk-ws-unset" : ""}${outside ? " qzk-ws-outside" : ""}`} data-outside={outside ? "true" : undefined} title={unset ? "Not set: no dead layer is sent until you type a value" : outside ? OUTSIDE_RULE : scopeTip}>
      <span className="qzk-ws-vline" data-set={colour ? "true" : undefined} style={colour ? ({ "--qzk-set": colour } as React.CSSProperties) : undefined}>
        {tied !== undefined ? <TiedMark label={label} expr={tied} /> : <FitBox label={label} checked={fitted} mixed={mixed} onToggle={onFit} />}
        <BufferedNumberField
          className="qzk-ws-num"
          aria-label={label}
          value={shownValue(field, param.value, unit)}
          title={String(exactShown(field, param.value, unit))}
          width={PARAM_CELL_WIDTH}
          required
          onValue={(v) => v !== undefined && onValue(storedValue(field, v, unit))}
        />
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
