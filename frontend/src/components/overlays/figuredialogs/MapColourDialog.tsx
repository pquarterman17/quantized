// The 2-D map's "Colour map" popup (double-click the colour bar, the map toolbar's Colours button or the map's menu).
// Tabs: Colours (palette, reverse, own colours, under / over / missing colours, centre) and Colour bar (show, side, size,
// title, ticks, text). Apply writes the map's colormap and look (`lib/mapLook.ts`) as ONE undo step and keeps the popup
// open; OK applies and closes; Cancel closes and keeps what was applied (useApplySession). Mounted in the lazy FigureDialogs host.

import "../../../store/moreActionsWarm";
import { useMemo, useState, type KeyboardEvent } from "react";

import { mapPageView } from "../../../lib/mapPageView";
import { cleanMapLook } from "../../../lib/mapLook";
import { mapViewFor } from "../../../lib/mapView";
import { useApplySession } from "../../../lib/useApplySession";
import { asOneEditStep } from "../../../store/undoStep";
import { useApp } from "../../../store/useApp";
import ApplyButtons from "./ApplyButtons";
import MapBarTab from "./MapBarTab";
import MapColoursTab from "./MapColoursTab";
import MapLevelsTab from "./MapLevelsTab";
import { draftOf, storeOf, type ColourDraft } from "./mapColourDraft";
import { applyMapLook } from "../../../store/mapLookApply";

const TABS = ["Colours", "Levels and lines", "Colour bar"] as const;

export default function MapColourDialog({ datasetId, windowId, onClose }: { datasetId: string; windowId?: string; onClose: () => void }) {
  const view = useApp((s) => mapViewFor(s.mapViews, datasetId));
  const entries = useApp((s) => s.originFigures);
  const figureId = useApp((s) => (windowId === undefined ? undefined : s.plotWindows.find((w) => w.id === windowId)?.pageId));
  const name = useApp((s) => s.datasets.find((d) => d.id === datasetId)?.name ?? "");
  const page = useMemo(() => mapPageView(entries, datasetId, figureId), [entries, datasetId, figureId]);
  const pageStops = page?.palette?.stops ?? null;
  const look = useMemo(() => cleanMapLook(view.look), [view.look]);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Colours");
  const [draft, setDraft] = useState<ColourDraft>(() => draftOf(view.colormap, look, pageStops !== null));
  const patch = (p: Partial<ColourDraft>) => setDraft((d) => ({ ...d, ...p }));
  const inSession = useApplySession("map colours");
  const contourOn = useApp((s) => s.contourOn);
  const contourCount = useApp((s) => s.contourLevelCount);
  const setMapColormap = useApp((s) => s.setMapColormap);

  const apply = () => {
    const next = storeOf(draft, view.colormap, pageStops !== null);
    inSession(() => asOneEditStep(useApp.getState, "map colours", () => {
      setMapColormap(datasetId, next.colormap);
      applyMapLook(datasetId, next.look);
    }));
  };
  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    setTab((t) => TABS[(TABS.indexOf(t) + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 380 }}>
      <div className="qzk-ds-meta">{name}</div>
      <div role="tablist" aria-label="Colour map settings" style={{ display: "flex", gap: 4 }} onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} className={tab === t ? "qz-btn qz-primary" : "qz-btn"} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={tab} style={{ minHeight: 220 }}>
        {tab === "Colours" && <MapColoursTab draft={draft} patch={patch} colormap={view.colormap} pageStops={pageStops} on3d={view.view3d !== undefined} />}
        {tab === "Levels and lines" && <MapLevelsTab draft={draft} patch={patch} legacyOn={contourOn} legacyCount={contourCount} on3d={view.view3d !== undefined} />}
        {tab === "Colour bar" && <MapBarTab draft={draft} patch={patch} logZ={view.logZ} on3d={view.view3d !== undefined} titleHint={page?.zLabel} />}
      </div>
      <div style={{ display: "flex", gap: 6, justifyContent: "space-between", marginTop: 4 }}>
        <button type="button" className="qz-btn qz-ghost" title="Back to the map's default colours and colour bar (applies on Apply)" onClick={() => setDraft(draftOf("viridis", undefined, false))}>
          Reset colours
        </button>
        <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
