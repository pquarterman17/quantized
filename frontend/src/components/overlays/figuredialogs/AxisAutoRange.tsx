// The Auto button of the Axis popup on an imported statistics page: clears From and To AND the range the page seeds under them (its saved Y range,
// a ridgeline's min and max), so the axis scales to its data again. A blank field alone only hands the page's own range back
// (`lib/statPageAxes.autoRangePatch`). Staged like every field of the popup: it takes effect on Apply or OK.

import type { AxisDraft } from "../../../lib/axisDialogModel";
import { hasSeededRange } from "../../../lib/statPageAxes";
import { useApp } from "../../../store/useApp";
import { Button } from "../../primitives/ButtonSelect";

interface Props {
  axis: "x" | "y" | "y2";
  name: string;
  draft: AxisDraft;
  set: <K extends keyof AxisDraft>(k: K, v: AxisDraft[K]) => void;
}

export default function AxisAutoRange({ axis, name, draft, set }: Props) {
  const seeded = useApp((s) => axis !== "y2" && hasSeededRange(s, axis));
  if (!seeded) return null;
  const on = !!draft.autoRange && draft.from.trim() === "" && draft.to.trim() === "";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <Button
        type="button" size="sm" aria-label={`${name} Auto range`} aria-pressed={on}
        title="Scale this axis to its data: clears From and To and the range the imported page saved (Apply to take effect)"
        onClick={() => { set("from", ""); set("to", ""); set("autoRange", true); }}
      >
        Auto
      </Button>
      {on && <span className="qzk-helptext" role="note" style={{ color: "var(--text-faint)" }}>The saved range is dropped when you press Apply.</span>}
    </div>
  );
}
