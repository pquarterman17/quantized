// A statistics panel of a multi-panel Origin page (F-560): the cell of a violin layer, drawn by the Stat stage's own
// pipeline (`useStatStage` + `StatStagePlot`, the pair the full-page Statistics view and a background window use) over the
// layer's picks, so a panel and the full-page view of the same layer cannot differ. NOT interactive: no zoom, no tools, no
// picks of its own, no curve popup (a double-click does nothing here), and the cell's tooltip says so. Loaded on demand
// (`lazyRegion`) by `MultiPanelStage`.

import { useEffect, useMemo } from "react";

import { withTextGroupChannels } from "../../lib/groupableColumns";
import { registerStatPanelExporter, statPanelKey } from "../../lib/statPanelExport";
import type { SpatialPanel } from "../../lib/multipanel";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStagePlot from "./StatStagePlot";
import { emptyPanelNote } from "./statPanelEmpty";
import { useStatStage } from "./useStatStage";

const noSeedConsumed = () => {};

export const STAT_PANEL_TIP = "A statistics panel of the Origin page: it draws what the full-page Statistics view draws for this layer. It has no zoom, tools or popup of its own.";

export default function StatPanelCell({ panel, dataset, bandScale = 1, drop }: { panel: SpatialPanel; dataset: Dataset; bandScale?: number; drop?: { x: boolean; y: boolean } }) {
  const ds = useMemo(() => withTextGroupChannels(dataset), [dataset]);
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const showLegend = useApp((s) => s.showLegend);
  const st = useStatStage({
    active: ds, yKeys: null, xKey: null, seriesOrder: null, seed: null, onSeedConsumed: noSeedConsumed,
    picks: panel.stat?.picks ?? null,
    showGroupN: false, // Origin's statistics pages carry no n= over their boxes and violins
  });
  // the page export asks this panel's own exporter for the request the full-page view would send (lib/statPanelExport)
  const notes = useMemo(() => (panel.annotations?.length || panel.shapes?.length ? { annotations: panel.annotations ?? [], shapes: panel.shapes ?? [], xLim: panel.xLim } : undefined), [panel.annotations, panel.shapes, panel.xLim]);
  const key = statPanelKey(panel);
  useEffect(() => registerStatPanelExporter(key, st.exportFigure), [key, st.exportFigure]);
  // the page's band plan shrank the bands: this cell's margins and text shrink with it (`plotRect`), as the layout around it assumes
  const scaled = useMemo(() => {
    const note = emptyPanelNote(st.draw); // the layer's saved range holds none of its values: the panel says so inside its frame
    const d = st.draw && note && (st.draw.mode === "box" || st.draw.mode === "violin") ? { ...st.draw, panelNote: note } : st.draw;
    return d && (bandScale < 1 || drop?.x || drop?.y) ? { ...d, bandScale, ...(drop?.x || drop?.y ? { bandDrop: drop } : {}) } : d;
  }, [st.draw, bandScale, drop]);
  return (
    <div data-testid="stat-panel-cell" data-band-scale={bandScale} data-band-drop={`${drop?.x ? "x" : ""}${drop?.y ? "y" : ""}`} title={STAT_PANEL_TIP} style={{ position: "absolute", inset: 0 }}>
      <StatStagePlot draw={scaled} drawFacets={null} theme={theme} accent={accent} sel={null} right={0} errorNote={st.errorNote} showLegend={showLegend} notes={notes} />
      {st.error && (
        <div className="qzk-ds-meta" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", padding: 12 }}>
          {st.error}
        </div>
      )}
    </div>
  );
}
