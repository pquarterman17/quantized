// The curve popup of ONE CURVE OF ONE PANEL of an imported page (docs/panels_own_contract.md, section 4): double-click a curve on the panel.
// Line and Symbol are the SAME tabs the single plot's Plot details mounts, over a draft of that curve; the name is its legend text. Apply
// writes only what changed, over the import (`lib/panelCurveCommit.ts`): the popup session is one undo step. Error bars, fills, marks and point
// labels belong to the imported layer and are shown disabled, with the reason. Mounted in the lazy `FigureDialogs` host.

import { useMemo, useState } from "react";

import { commitPanelCurve } from "../../../lib/panelCurveCommit";
import { PANEL_STYLE_KEYS } from "../../../lib/panelViews";
import type { SeriesStyle } from "../../../lib/types";
import { useApplySession } from "../../../lib/useApplySession";
import { useApp } from "../../../store/useApp";
import type { DraftSetStyle } from "../../../store/commitCurveDraft";
import ApplyButtons from "./ApplyButtons";
import PopupTabs from "./PopupTabs";
import LineTab from "./curve/LineTab";
import SymbolTab from "./curve/SymbolTab";
import type { CurveContext } from "./curve/useCurveContext";
import { usePanelScope } from "./usePanelScope";
import DialogSubject from "./DialogSubject";
import { Button } from "../../primitives/ButtonSelect";

const OFF = ["Error bars", "Fill and bars", "Marks", "Labels", "Rows"] as const;
const WHY = "Belongs to the imported layer: not editable on a panel of an imported page.";
const TABS = ["Line", "Symbol", ...OFF] as const;
const OFF_WHY = Object.fromEntries(OFF.map((t) => [t, WHY])) as Partial<Record<(typeof TABS)[number], string>>;

export default function PanelCurveStyleDialog({ channel, panel, onClose }: { channel: number; panel: string; onClose: () => void }) {
  const ctx = usePanelScope({ panel });
  const sheet = useApp((s) => s.datasets.find((d) => d.id === ctx?.base.datasetId));
  const [style, setStyle] = useState<SeriesStyle>(() => ({ ...ctx?.shown.seriesStyles?.[channel] }));
  const [name, setName] = useState<string>(() => ctx?.shown.seriesLabels?.[channel] ?? "");
  const [tab, setTab] = useState<"Line" | "Symbol">("Line");
  const inSession = useApplySession("edit panel curve");
  const [issue, setIssue] = useState("");
  const setSeriesStyle: DraftSetStyle = (_ch, patch) => setStyle((s) => ({ ...s, ...patch }));
  const curve: CurveContext = useMemo(() => ({ datasetId: sheet?.id ?? null, labels: sheet?.data.labels ?? [], rowCount: sheet?.data.time.length ?? 0, cycle: { on: false, channels: [] } }), [sheet]);
  if (!ctx) return <p className="qzk-analysis-input-issue warning" role="status">This panel is no longer on the page.</p>;
  const own = Object.keys(ctx.own?.seriesStyles?.[channel] ?? {}).concat(ctx.own?.seriesLabels?.[channel] !== undefined ? ["name"] : []);
  const label = sheet?.data.labels[channel] ?? `Series ${channel + 1}`;
  const apply = (): boolean => {
    const r = inSession(() => commitPanelCurve(panel, channel, style, name));
    setIssue(r.ok ? "" : `Not applied: ${r.reason}.`);
    return r.ok;
  };
  const importStyle = ctx.base.seriesStyles?.[channel] ?? {};
  const props = { channel, style, setSeriesStyle, ctx: curve };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 360 }}>
      <DialogSubject kind="Curve" name={`${name || label} (panel ${ctx.index + 1}${ctx.sheet ? `, “${ctx.sheet}”` : ""})`} />
      <PopupTabs tabs={TABS} tab={tab} onTab={(t) => setTab(t as "Line" | "Symbol")} label="Curve settings" idPrefix="panelcurve" disabled={OFF_WHY} />
      <div role="tabpanel" id="panelcurve-panel" aria-labelledby={`panelcurve-tab-${tab}`} style={{ minHeight: 160 }}>
        {own.length > 0 && <div className="qzk-helptext" role="note">{`Set on this panel: ${own.filter((k) => k === "name" || (PANEL_STYLE_KEYS as readonly string[]).includes(k)).join(", ")}.`}</div>}
        <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "70px 1fr", alignItems: "center", gap: 8 }}>
        <span>Name</span>
        <input className="qz-input" aria-label="Curve name" value={name} placeholder={label} title="The text of this curve's legend row; empty draws no row" onChange={(e) => setName(e.target.value)} />
      </label>
      {tab === "Line" ? <LineTab {...props} /> : <SymbolTab {...props} />}</div>
      {issue && <p className="qzk-analysis-input-issue warning" role="alert">{issue}</p>}
      <div style={{ display: "flex", gap: 6, justifyContent: "space-between", marginTop: 4 }}>
        <Button type="button" variant="ghost" title="This curve back to what the import decoded (applies on Apply)" onClick={() => { setStyle({ ...importStyle }); setName(ctx.base.seriesLabels?.[channel] ?? ""); }}>Reset style</Button>
        <ApplyButtons onOk={() => { if (apply()) onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
