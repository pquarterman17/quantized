// Legend formatting, opened by double-clicking the legend box or from the
// "Legend…" command / legend context menu (figure polish, audit 6 lane M):
// show/hide, corner, and each entry's label. Labels go through
// `setSeriesLabel`, the SAME store field the inline label editor and the
// export read, so the legend and a vector export agree. Apply writes and keeps
// the popup open, OK applies and closes, Cancel closes and keeps what was
// applied; the popup session is ONE undo step (useApplySession). "Reset
// position" is the old double-click behaviour, kept here. Mounted
// in the lazy `FigureDialogs` host, which owns the modal frame and focus.

import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import { effectiveChannels } from "../../../lib/plotdata";
import { nearestLegendCorner } from "../../../lib/plotview";
import { withUnit } from "../../../lib/unitDisplay";
import { setTextFont } from "../../../store/textFonts";
import { asOneEditStep } from "../../../store/undoStep";
import type { AxisLabelStyle } from "../../../lib/types";
import { useActiveDataset, useApp, type LegendPos } from "../../../store/useApp";
import { Checkbox } from "../../primitives/Checkbox";
import ApplyButtons from "./ApplyButtons";
import FontFields from "./FontFields";
import LegendPositionField from "./LegendPositionField";
import { useApplySession } from "../../../lib/useApplySession";

export default function LegendDialog({ onClose }: { onClose: () => void }) {
  const active = useActiveDataset();
  const v = useApp(useShallow((s) => ({
    showLegend: s.showLegend, legendPos: s.legendPos, legendXY: s.legendXY, legendFrameXY: s.legendFrameXY,
    yKeys: s.yKeys, xKey: s.xKey, seriesOrder: s.seriesOrder, seriesLabels: s.seriesLabels,
    setShowLegend: s.setShowLegend, setLegendPos: s.setLegendPos, setLegendXY: s.setLegendXY,
    setSeriesLabel: s.setSeriesLabel, recordHistory: s.recordHistory, legendFont: s.legendFont,
  })));
  const [show, setShow] = useState(v.showLegend);
  const [pos, setPos] = useState<LegendPos>(v.legendPos);
  const [font, setFont] = useState<AxisLabelStyle | undefined>(v.legendFont);
  const channels = useMemo(
    () => (active ? [...new Set(effectiveChannels(active.data, v.yKeys, v.xKey, active.channelRoles, v.seriesOrder))] : []),
    [active, v.yKeys, v.xKey, v.seriesOrder],
  );
  // The legend row's own default text: "label (unit)", as PlotLegend draws it.
  const own = (ch: number) => withUnit(active?.data.labels[ch] ?? `Series ${ch + 1}`, active?.data.units[ch]);
  const [labels, setLabels] = useState<Record<number, string>>(() =>
    Object.fromEntries(channels.map((ch) => [ch, v.seriesLabels[ch] ?? ""])),
  );
  const free = !!v.legendXY || !!v.legendFrameXY;

  const inSession = useApplySession("legend formatting");
  const apply = () => {
    inSession(() => asOneEditStep(useApp.getState, "legend formatting", () => {
      if (show !== v.showLegend) v.setShowLegend(show);
      if (pos !== v.legendPos) {
        v.setLegendPos(pos);
        // A dragged or frame-anchored legend ignores the corner: picking one
        // means "put it there", so the free position goes.
        if (free) v.setLegendXY(null);
      }
      // Written whole (size, bold, italic), so a cleared size or an unticked box really clears it.
      if (JSON.stringify(font ?? null) !== JSON.stringify(v.legendFont ?? null)) {
        setTextFont("legend", { size: font?.size, bold: !!font?.bold, italic: !!font?.italic });
      }
      for (const ch of channels) {
        if ((labels[ch] ?? "").trim() !== (v.seriesLabels[ch] ?? "")) v.setSeriesLabel(ch, labels[ch] ?? "");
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
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 340 }}>
      <Checkbox checked={show} onChange={setShow}>Show legend</Checkbox>
      <LegendPositionField value={pos} onChange={setPos} />
      <FontFields name="Legend" font={font} onChange={(patch) => setFont((f) => ({ ...f, ...patch }))} />
      <div className="qzk-field-lbl" style={{ margin: 0 }}>Entries</div>
      <ul aria-label="Legend entries" style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
        {channels.length === 0 && <li className="qzk-ds-meta">No curves plotted.</li>}
        {channels.map((ch) => (
          <li key={ch}>
            <input
              type="text"
              className="qz-input"
              style={{ width: "100%" }}
              aria-label={`Legend entry for ${own(ch)}`}
              placeholder={own(ch)}
              value={labels[ch] ?? ""}
              onChange={(e) => setLabels((l) => ({ ...l, [ch]: e.target.value }))}
            />
          </li>
        ))}
      </ul>
      <div className="qzk-helptext">Overlay, linked-curve and fit rows are renamed in the legend itself (double-click the row).</div>
      <div style={{ display: "flex", gap: 6, justifyContent: "space-between", marginTop: 4 }}>
        <button type="button" className="qz-btn qz-ghost" disabled={!free} onClick={resetPosition}>Reset position</button>
        <span style={{ display: "flex", gap: 6 }}>
          <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} />
        </span>
      </div>
    </div>
  );
}
