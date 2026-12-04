// Legend formatting, opened by double-clicking the legend box (a double-click on a row still renames) or from the "Legend…" command
// / legend context menu. Three sections over one draft: the box (show, corner, title, frame, background, columns, swatch, row gap), the
// text (family, size, bold, italic, colour) and the rows (show row, text, own order, "Reset to curves"). Labels go through
// `setSeriesLabel`, the SAME store field the inline label editor and the export read; the look and the row lists are
// `PlotView.legendLook`, drawn by every legend (`lib/legendLookCss.ts`) and sent to every export (`lib/legendLookWire.ts`). Apply writes
// and keeps the popup open, OK applies and closes, Cancel closes and keeps what was applied; the popup session is ONE undo step
// (useApplySession). "Reset position" is the old double-click behaviour, kept here. On a statistics plot the layout fields and the rows
// are greyed with the reason: its legends are drawn by the statistics painters. Mounted in the lazy `FigureDialogs` host.

import { useMemo, useState, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";

import { effectiveChannels } from "../../../lib/plotdata";
import { nearestLegendCorner } from "../../../lib/plotview";
import { withUnit } from "../../../lib/unitDisplay";
import { setTextFont } from "../../../store/textFonts";
import { asOneEditStep } from "../../../store/undoStep";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { useApplySession } from "../../../lib/useApplySession";
import ApplyButtons from "./ApplyButtons";
import { draftFromView, lookFromDraft, sameDraft, type LegendDraft } from "./legend/legendDraft";
import LegendBoxTab, { type SetLegend } from "./legend/LegendBoxTab";
import LegendRowsTab from "./legend/LegendRowsTab";
import LegendTextTab from "./legend/LegendTextTab";

/** One block of the popup under its own heading: the legend's box, its text, its rows. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="qzk-field-lbl" style={{ margin: 0, fontWeight: 700 }}>{title}</div>
      {children}
    </section>
  );
}

export default function LegendDialog({ onClose }: { onClose: () => void }) {
  const active = useActiveDataset();
  const v = useApp(useShallow((s) => ({
    showLegend: s.showLegend, legendPos: s.legendPos, legendXY: s.legendXY, legendFrameXY: s.legendFrameXY, legendTitle: s.legendTitle,
    yKeys: s.yKeys, xKey: s.xKey, seriesOrder: s.seriesOrder, seriesLabels: s.seriesLabels, legendLook: s.legendLook,
    setShowLegend: s.setShowLegend, setLegendPos: s.setLegendPos, setLegendXY: s.setLegendXY,
    setSeriesLabel: s.setSeriesLabel, recordHistory: s.recordHistory, legendFont: s.legendFont, statMode: s.statMode,
  })));
  const channels = useMemo(
    () => (active ? [...new Set(effectiveChannels(active.data, v.yKeys, v.xKey, active.channelRoles, v.seriesOrder))] : []),
    [active, v.yKeys, v.xKey, v.seriesOrder],
  );
  // The legend row's own default text: "label (unit)", as PlotLegend draws it.
  const own = (ch: number) => withUnit(active?.data.labels[ch] ?? `Series ${ch + 1}`, active?.data.units[ch]);
  const [draft, setDraft] = useState<LegendDraft>(() => draftFromView(v, channels));
  const free = !!v.legendXY || !!v.legendFrameXY;
  const set: SetLegend = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const layoutOff = v.statMode ? "A statistics plot's legend keeps its own layout." : null;

  const inSession = useApplySession("legend formatting");
  const apply = () => {
    const was = draftFromView(v, channels);
    if (sameDraft(draft, was)) return;
    inSession(() => asOneEditStep(useApp.getState, "legend formatting", () => {
      if (draft.show !== v.showLegend) v.setShowLegend(draft.show);
      if (draft.pos !== v.legendPos) {
        v.setLegendPos(draft.pos);
        // A dragged or frame-anchored legend ignores the corner: picking one means "put it there", so the free position goes.
        if (free) v.setLegendXY(null);
      }
      // Written whole (size, bold, italic), so a cleared size or an unticked box really clears it.
      if (JSON.stringify(draft.font ?? null) !== JSON.stringify(v.legendFont ?? null)) {
        setTextFont("legend", { size: draft.font?.size, bold: !!draft.font?.bold, italic: !!draft.font?.italic });
      }
      // These two are plain fields with no setter of their own: the history entry is taken here (the session merges every entry into one).
      const title = draft.title.trim();
      if (title !== (v.legendTitle ?? "")) {
        v.recordHistory("legend title");
        useApp.setState({ legendTitle: title || null });
      }
      // The look is written only when it changed, and only the keys it holds: nothing set is no field at all (an untouched plot saves none).
      const look = lookFromDraft(draft, channels);
      if (JSON.stringify(look ?? null) !== JSON.stringify(lookFromDraft(was, channels) ?? null)) {
        v.recordHistory("legend look");
        useApp.setState({ legendLook: look });
      }
      for (const r of draft.rows) {
        if (r.text.trim() !== (v.seriesLabels[r.channel] ?? "")) v.setSeriesLabel(r.channel, r.text);
      }
    }));
  };
  const resetPosition = () => {
    inSession(() => asOneEditStep(useApp.getState, "reset legend position", () => {
      if (v.legendXY) v.setLegendPos(nearestLegendCorner(v.legendXY[0], v.legendXY[1]));
      else v.recordHistory("reset legend position");
      v.setLegendXY(null);
    }));
    onClose();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 380 }}>
      <Section title="Box"><LegendBoxTab draft={draft} set={set} layoutOff={layoutOff} /></Section>
      <Section title="Text"><LegendTextTab draft={draft} set={set} /></Section>
      <Section title="Rows"><LegendRowsTab draft={draft} set={set} own={own} natural={channels} off={layoutOff} /></Section>
      <div style={{ display: "flex", gap: 6, justifyContent: "space-between", marginTop: 4 }}>
        <button type="button" className="qz-btn qz-ghost" disabled={!free} onClick={resetPosition}>Reset position</button>
        <span style={{ display: "flex", gap: 6 }}>
          <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} />
        </span>
      </div>
    </div>
  );
}
