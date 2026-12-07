// The popup of a legend after the first (`PlotView.moreLegends`), opened by a double-click on that box: its title, frame, background,
// columns, swatch and spacing, its text family and colour, and the curves it lists, in its order. The same blocks as the first legend's
// popup, over the same draft; size, bold and italic follow the first legend. One Apply is one undo step; the curves' own legend texts are
// the same `seriesLabels` every legend reads.
import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import { useApplySession } from "../../../../lib/useApplySession";
import { readMoreLegends } from "../../../../lib/moreLegends";
import { effectiveChannels } from "../../../../lib/plotdata";
import { withUnit } from "../../../../lib/unitDisplay";
import { patchMoreLegend } from "../../../../store/moreLegends";
import { asOneEditStep } from "../../../../store/undoStep";
import { useActiveDataset, useApp } from "../../../../store/useApp";
import ApplyButtons from "../ApplyButtons";
import { draftFromMore, moreFromDraft, sameDraft, type LegendDraft } from "./legendDraft";
import LegendBoxTab, { type SetLegend } from "./LegendBoxTab";
import LegendRowsTab from "./LegendRowsTab";
import LegendTextTab from "./LegendTextTab";
import PopupTabs from "../PopupTabs";
import { LEGEND_TABS } from "./legendTabs";

export default function MoreLegendDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const active = useActiveDataset();
  const raw = useApp((s) => s.moreLegends);
  const v = useApp(useShallow((s) => ({ yKeys: s.yKeys, xKey: s.xKey, seriesOrder: s.seriesOrder, seriesLabels: s.seriesLabels, setSeriesLabel: s.setSeriesLabel })));
  const m = useMemo(() => readMoreLegends(raw).find((x) => x.id === id), [raw, id]);
  const channels = useMemo(
    () => (active ? [...new Set(effectiveChannels(active.data, v.yKeys, v.xKey, active.channelRoles, v.seriesOrder))] : []),
    [active, v.yKeys, v.xKey, v.seriesOrder],
  );
  const own = (ch: number) => withUnit(active?.data.labels[ch] ?? `Series ${ch + 1}`, active?.data.units[ch]);
  const [draft, setDraft] = useState<LegendDraft | null>(() => (m ? draftFromMore(m, channels, v.seriesLabels) : null));
  const [tab, setTab] = useState<(typeof LEGEND_TABS)[number]>("Box");
  const inSession = useApplySession("legend formatting");
  if (!m || !draft) return <div className="qzk-ds-meta">This legend no longer exists.</div>;
  const set: SetLegend = (key, value) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const apply = () => {
    if (sameDraft(draft, draftFromMore(m, channels, v.seriesLabels))) return;
    inSession(() => asOneEditStep(useApp.getState, "legend formatting", () => {
      patchMoreLegend(id, moreFromDraft(draft, m, channels));
      for (const r of draft.rows) if (r.text.trim() !== (v.seriesLabels[r.channel] ?? "")) v.setSeriesLabel(r.channel, r.text);
    }));
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 380 }}>
      <PopupTabs tabs={LEGEND_TABS} tab={tab} onTab={setTab} label="Legend settings" idPrefix="legend" />
      <div role="tabpanel" id="legend-panel" aria-labelledby={`legend-tab-${tab}`}>
        <div hidden={tab !== "Box"}><LegendBoxTab draft={draft} set={set} layoutOff={null} extra /></div>
        <div hidden={tab !== "Text"}><LegendTextTab draft={draft} set={set} extra /></div>
        <div hidden={tab !== "Rows"}><LegendRowsTab draft={draft} set={set} own={own} natural={channels} off={null} extra /></div>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
