import { Button } from "../../primitives";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { useMagSeriesCompare } from "./useMagSeriesCompare";
import Icon from "../../primitives/Icon";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

export default function MagComparePane() {
  const c = useMagSeriesCompare();
  return (
    <div style={{ marginTop: 12 }}>
      <div className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
        Overlays the selected worksheets as one worksheet of X, Y pairs{c.channel ? ` for "${c.channel}"` : ""}.
      </div>
      <div style={{ marginTop: 12 }}>
        <Button variant="primary" size="sm" disabled={c.busy || c.problem !== null} disabledReason={c.problem ?? (c.busy && "Still working; wait for it to finish.")} onClick={() => void c.compare()}>
          {c.busy ? "Comparing…" : <span>Create comparison of {c.count} worksheet{c.count === 1 ? "" : "s"} <Icon d={ARROW_RIGHT} /></span>}
        </Button>
      </div>
      {/* beside a result the selection is the result itself: "select at least two" would contradict the line under it */}
      {c.problem && !c.shown && <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--warn, #c90)" }}>{c.problem}</div>}
      {c.stale && <OutOfDateNote block>the data, selection or response changed after the last comparison. Create it again.</OutOfDateNote>}
      {c.shown && c.shown.summary.length > 0 && (
        <ul className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--text-faint)", paddingLeft: 16 }}>
          {c.shown.summary.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      {c.shown?.warning && <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--warn, #c90)" }}>{c.shown.warning}</div>}
      {c.shown?.error && <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--danger)" }}>{c.shown.error}</div>}
    </div>
  );
}
