// The "Panels" window of an imported page: ONE popup with three tabs for what used to be three popups. "Row range" is a panel's
// worksheet rows (Origin's per-data-plot Rows from / to), "Place" is its frame on the page, "Grid" lays every panel out in rows
// and columns. Every way in (a double-click on a panel, its chip, Arrange panels, the command palette) opens this window on the
// matching tab. The window is a thin shell: the tabs write through its ONE popup session (one undo step across all of them), and
// OK / Apply write only the tabs that were edited. The open tab is remembered while the window is open, never saved in a file.

import { useRef, useState } from "react";

import { spatialPanelsOf } from "../../../lib/composition";
import { panelRangeKey } from "../../../lib/panelKey";
import { useApplySession } from "../../../lib/useApplySession";
import type { PanelsTab } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import ApplyButtons from "./ApplyButtons";
import PanelGridTab from "./PanelGridTab";
import PanelPlaceTab from "./PanelPlaceTab";
import PanelRowsTab from "./PanelRowsTab";
import type { PanelsTabHandle } from "./panelsTabHandle";
import PopupTabs from "./PopupTabs";

const PANELS_TABS: readonly PanelsTab[] = ["Row range", "Place", "Grid"];

export default function PanelsDialog({ tab: first, panelKey, onClose }: { tab: PanelsTab; panelKey?: string; onClose: () => void }) {
  const composition = useApp((s) => s.composition);
  const panels = spatialPanelsOf(composition) ?? [];
  const keys = panels.map((p, i) => panelRangeKey(p, i));
  const [tab, setTab] = useState<PanelsTab>(first);
  const [key, setKey] = useState(panelKey ?? keys[0]);
  const [note, setNote] = useState("");
  const session = useApplySession("arrange panels");
  const handles: Record<PanelsTab, React.MutableRefObject<PanelsTabHandle | null>> = {
    "Row range": useRef<PanelsTabHandle | null>(null), Place: useRef<PanelsTabHandle | null>(null), Grid: useRef<PanelsTabHandle | null>(null),
  };
  const edited = () => PANELS_TABS.some((t) => handles[t].current?.touched);
  const applyAll = (): boolean => {
    for (const t of PANELS_TABS) {
      const h = handles[t].current;
      if (h?.touched && !h.apply()) { setTab(t); return false; }
    }
    setNote("");
    return true;
  };
  const index = key === undefined ? -1 : keys.indexOf(key);
  const common = { session };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, width: 440, maxWidth: "100%" }}>
      <PopupTabs tabs={PANELS_TABS} tab={tab} onTab={setTab} label="Panels" idPrefix="panels" />
      {tab !== "Grid" && panels.length > 0 && (
        <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "50px 1fr", alignItems: "center", gap: 8 }}>
          <span>Panel</span>
          <select className="qz-select" aria-label="Panel" value={key ?? ""} onChange={(e) => {
            if (edited()) { setNote("Apply or cancel what you typed before choosing another panel."); return; }
            setNote("");
            setKey(e.target.value);
          }}>
            {panels.map((p, i) => <option key={keys[i]} value={keys[i]}>{`Panel ${i + 1}${p.inset ? " (inset)" : ""}`}</option>)}
          </select>
        </label>
      )}
      {note && <p className="qzk-analysis-input-issue warning" role="status">{note}</p>}
      <div role="tabpanel" id="panels-panel" aria-labelledby={`panels-tab-${tab}`} style={{ display: "flex", flexDirection: "column" }}>
        <div hidden={tab !== "Row range"}>{key !== undefined && index >= 0 ? <PanelRowsTab key={key} panelKey={key} index={index} handle={handles["Row range"]} {...common} /> : <NoPanel />}</div>
        <div hidden={tab !== "Place"}>{key !== undefined && index >= 0 ? <PanelPlaceTab key={key} panel={key} handle={handles.Place} {...common} /> : <NoPanel />}</div>
        <div hidden={tab !== "Grid"}><PanelGridTab handle={handles.Grid} {...common} /></div>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons onOk={() => { if (applyAll()) onClose(); }} onApply={applyAll} onCancel={onClose} />
      </div>
    </div>
  );
}

const NoPanel = () => <p className="qzk-analysis-input-issue warning" role="status">This panel is no longer on the page.</p>;
