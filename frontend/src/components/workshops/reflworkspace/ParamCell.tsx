// Model pane: one value cell of the layer table. A plain right-aligned number (a bordered field only on hover, focus
// and click) and after it the free/fixed dot, or the tied mark when a constraint sets the value. A per-sample cell
// with no override is blank (it reads "same as S1"); typing creates the override and clearing the box removes it.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import FitToggle, { TiedMark } from "./FitToggle";
import { displayValue, fromShown, PARAM_CELL_WIDTH, toShown } from "./modelPaneView";
import type { LayerField, WsParam } from "./reflWsTypes";

export default function ParamCell({
  field,
  label,
  param,
  same,
  disabled = false,
  tied,
  tiedByDomain = false,
  onValue,
  onVary,
  onClear,
}: {
  field: LayerField;
  /** Accessible name, e.g. "Film thickness" or "S2 Film thickness". */
  label: string;
  /** The cell's own parameter; undefined = a sample cell without an override. */
  param: WsParam | undefined;
  /** The primary value a blank sample cell stands for (shown as a hint). */
  same?: WsParam;
  disabled?: boolean;
  /** The expression of the constraint that sets this value, if one does. */
  tied?: string;
  /** The tie is the one that makes this stack a magnetic domain of the first (it is not a constraint the user can edit). */
  tiedByDomain?: boolean;
  onValue: (value: number) => void;
  onVary: (vary: boolean) => void;
  /** Sample cells only: the box was cleared, remove the override. */
  onClear?: () => void;
}) {
  if (disabled) return <span className="qzk-ws-na" aria-label={`${label} not applicable`}>—</span>;
  const vary = param?.vary ?? false;
  return (
    <span className="qzk-ws-cell">
      <BufferedNumberField
        className="qzk-ws-num"
        aria-label={label}
        value={param ? displayValue(field, param.value) : undefined}
        placeholder={same ? String(displayValue(field, same.value)) : undefined}
        title={param ? `${toShown(field, param.value)}` : undefined}
        width={PARAM_CELL_WIDTH}
        onValue={(v) => (v === undefined ? onClear?.() : onValue(fromShown(field, v)))}
        required={onClear === undefined}
      />
      {param && (tied !== undefined ? <TiedMark label={label} expr={tied} derived={tiedByDomain} /> : <FitToggle label={label} vary={vary} onToggle={() => onVary(!vary)} />)}
    </span>
  );
}
