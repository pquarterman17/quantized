// The legend popup of ONE PANEL of an imported page (docs/panels_own_contract.md, section 4): double-click its legend. A panel's legend is
// the import's own (a read-only key of its decoded curves), so what is editable here is whether it shows, its title and each row's text
// (the same text the curve popup's Name sets). Its box, frame, text look and corner follow the page and are shown disabled, with the reason.
// Apply writes only what changed (`lib/panelCurveCommit.ts`); the popup session is one undo step. Mounted in the lazy `FigureDialogs` host.

import { useState } from "react";

import { spatialPlottedChannels } from "../../../lib/multipanel";
import { commitPanelLegend } from "../../../lib/panelCurveCommit";
import { useApplySession } from "../../../lib/useApplySession";
import { useApp } from "../../../store/useApp";
import ApplyButtons from "./ApplyButtons";
import { usePanelScope } from "./usePanelScope";
import DialogSubject from "./DialogSubject";

const WHY = "An imported panel's legend takes its box and text look from the page.";

export default function PanelLegendDialog({ panel, onClose }: { panel: string; onClose: () => void }) {
  const ctx = usePanelScope({ panel });
  const sheet = useApp((s) => s.datasets.find((d) => d.id === ctx?.base.datasetId));
  const pageOn = useApp((s) => s.showLegend);
  const channels = ctx ? spatialPlottedChannels(ctx.shown) : [];
  const [show, setShow] = useState<boolean>(() => ctx?.shown.showLegend !== false);
  const [title, setTitle] = useState<string>(() => ctx?.shown.legendTitle ?? "");
  const [names, setNames] = useState<Record<number, string>>(() => Object.fromEntries(channels.map((c) => [c, ctx?.shown.seriesLabels?.[c] ?? ""])));
  const inSession = useApplySession("edit panel legend");
  const [issue, setIssue] = useState("");
  if (!ctx) return <p className="qzk-analysis-input-issue warning" role="status">This panel is no longer on the page.</p>;
  const apply = (): boolean => {
    const r = inSession(() => commitPanelLegend(panel, show, title, names));
    setIssue(r.ok ? "" : `Not applied: ${r.reason}.`);
    return r.ok;
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 360 }}>
      <DialogSubject kind="Panel" name={`${ctx.index + 1}${ctx.sheet ? ` · “${ctx.sheet}”` : ""}`} />
      <label className="qzk-field-lbl" style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" aria-label="Show this panel's legend" checked={show && pageOn} disabled={!pageOn} title={pageOn ? undefined : "The page's legend is off (Plot > Toggle legend)."} onChange={(e) => setShow(e.target.checked)} />
        Show legend on this panel
      </label>
      <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "70px 1fr", alignItems: "center", gap: 8 }}>
        <span>Title</span>
        <input className="qz-input" aria-label="Legend title" value={title} placeholder="none" onChange={(e) => setTitle(e.target.value)} />
      </label>
      <h3 style={{ margin: "4px 0" }}>Rows</h3>
      {channels.map((c) => (
        <label key={c} className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "70px 1fr", alignItems: "center", gap: 8 }}>
          <span>{`Curve ${channels.indexOf(c) + 1}`}</span>
          <input className="qz-input" aria-label={`Legend text of ${sheet?.data.labels[c] ?? `series ${c + 1}`}`} value={names[c] ?? ""} placeholder={sheet?.data.labels[c] ?? `Series ${c + 1}`} title="Empty draws no row for this curve" onChange={(e) => setNames((n) => ({ ...n, [c]: e.target.value }))} />
        </label>
      ))}
      <div className="qzk-helptext" role="note">{`Box, frame, background, columns, text look, corner and row order: ${WHY}`}</div>
      {issue && <p className="qzk-analysis-input-issue warning" role="alert">{issue}</p>}
      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons onOk={() => { if (apply()) onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
