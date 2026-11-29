// One panel of a spatial page (ROW_RANGE_CONTRACT 3.6 P2, plan item 31): Origin's per-data-plot "Rows from / to", on the
// worksheet the panel is drawn from. The popup is the only editor of a curve (OG23), so the window is set here and nowhere
// else; the page's chips and the export read it back. Both fields blank = every row (clears the window). Apply keeps the
// popup open, OK applies and closes, one undo step per session (useApplySession). An entry that is not a window of the
// panel's own sheet is refused with the reason, never clamped. A named range of that sheet can be chosen instead: the window
// then FOLLOWS it (a retarget, a row insert or delete moves it; one that cannot be read draws no rows and says why).

import { useState } from "react";

import { spatialPanelsOf } from "../../../lib/composition";
import { ownWindow, panelRangeKey } from "../../../lib/panelRowRanges";
import { rowRangeLabel } from "../../../lib/rowRange";
import { useApplySession } from "../../../lib/useApplySession";
import { linkPanelRowRange, setPanelRowRange } from "../../../store/panelRowRangeSet";
import { useApp } from "../../../store/useApp";
import ApplyButtons from "./ApplyButtons";

export default function PanelCurveDialog({ panelKey, index, onClose }: { panelKey: string; index: number; onClose: () => void }) {
  const panel = useApp((s) => spatialPanelsOf(s.composition)?.[index]);
  const sheet = useApp((s) => s.datasets.find((d) => d.id === panel?.datasetId));
  const stored = useApp((s) => s.panelRowRanges);
  const held = ownWindow(stored, panelKey);
  const setStatus = useApp((s) => s.setStatus);
  const [from, setFrom] = useState(held ? String(held.from + 1) : "");
  const [to, setTo] = useState(held ? String(held.to + 1) : "");
  const [named, setNamed] = useState(held?.named ?? "");
  const mine = useApp((s) => s.namedRanges).filter((r) => r.target.datasetId === panel?.datasetId); // a named range must belong to the panel's sheet
  const [issue, setIssue] = useState("");
  const inSession = useApplySession("panel row range");
  const rows = sheet?.data.time.length ?? 0;
  const here = !!panel && panelRangeKey(panel, index) === panelKey;
  const curves = panel && sheet ? panel.yKeys.map((k) => sheet.data.labels[k] ?? `Series ${k + 1}`).join(", ") : "";

  const apply = (): boolean => {
    if (!here || !sheet) return fail("this panel is no longer on the page");
    if (sheet.pending != null) return fail("the worksheet is still loading its rows");
    if (named) {
      const linked = inSession(() => linkPanelRowRange(panelKey, named));
      if (!linked.ok) return fail(linked.reason);
      setIssue("");
      setStatus(`panel ${index + 1} follows named range “${mine.find((r) => r.id === named)?.name ?? ""}” of “${sheet.name}”`);
      return true;
    }
    const blank = from.trim() === "" && to.trim() === "";
    const a = Number(from);
    const b = Number(to);
    if (!blank && (from.trim() === "" || to.trim() === "" || !Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a || b > rows)) {
      return fail(`enter both rows (1 to ${rows.toLocaleString()}), from at most to`);
    }
    const result = inSession(() => setPanelRowRange(panelKey, blank ? null : { from: a - 1, to: b - 1 }, rows));
    if (!result.ok) return fail(result.reason);
    setIssue("");
    setStatus(blank ? `panel ${index + 1}: every row of “${sheet.name}” is drawn` : `panel ${index + 1} draws ${rowRangeLabel({ from: a - 1, to: b - 1 })} of “${sheet.name}”`);
    return true;
  };
  const fail = (why: string): false => {
    setIssue(`Not applied: ${why}.`);
    return false;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 360 }}>
      <div className="qzk-ds-meta">{`Panel ${index + 1}${sheet ? ` · “${sheet.name}”` : ""}${curves ? ` · ${curves}` : ""}`}</div>
      {!here && <p className="qzk-analysis-input-issue warning" role="status">This panel is no longer on the page.</p>}
      {held?.named && held.refused !== undefined && <p className="qzk-analysis-input-issue warning" role="status">{`Following named range ${held.namedAs ?? ""}: not read (${held.refused}). The panel draws no rows.`}</p>}
      {mine.length > 0 && (
        <label>Named range
          <select className="qz-select" value={named} onChange={(e) => setNamed(e.target.value)}>
            <option value="">(rows typed below)</option>
            {mine.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
      )}
      <div className="qzk-row-range" role="group" aria-label="Panel row range">
        <label>Rows from
          <input className="qz-input" type="number" min={1} max={rows || undefined} value={named ? (held?.named === named && held.refused === undefined ? String(held.from + 1) : "") : from} disabled={!!named} placeholder="first" onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>to
          <input className="qz-input" type="number" min={1} max={rows || undefined} value={named ? (held?.named === named && held.refused === undefined ? String(held.to + 1) : "") : to} disabled={!!named} placeholder="last" onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <p className="qzk-ds-meta">{`The panel draws only these rows of its own worksheet (${rows.toLocaleString()} rows). Leave both blank to draw every row, or pick a named range to follow it.`}</p>
      {issue && <p className="qzk-analysis-input-issue warning" role="alert">{issue}</p>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons onOk={() => { if (apply()) onClose(); }} onApply={apply} onCancel={onClose} disabled={!here} />
      </div>
    </div>
  );
}
