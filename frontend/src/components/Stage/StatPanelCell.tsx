// A statistics panel of a multi-panel Origin page (F-560): the cell of a violin layer, drawn by the Stat stage's own
// pipeline (`useStatStage` + `StatStagePlot`, the pair the full-page Statistics view and a background window use) over the
// layer's picks, so a panel and the full-page view of the same layer cannot differ. Not interactive beyond what the page's
// cells give every panel (a double-click opens the sheet): no zoom, no tools, no picks of its own, and the stage says so
// in the cell's tooltip. Loaded on demand (`lazyRegion`) by `MultiPanelStage`.

import { useMemo } from "react";

import { withTextGroupChannels } from "../../lib/groupableColumns";
import type { SpatialPanel } from "../../lib/multipanel";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStagePlot from "./StatStagePlot";
import { useStatStage } from "./useStatStage";

const noSeedConsumed = () => {};

export const STAT_PANEL_TIP = "A statistics panel of the Origin page: it draws what the full-page Statistics view draws for this layer. No zoom or tools here; double-click opens its sheet.";

export default function StatPanelCell({ panel, dataset }: { panel: SpatialPanel; dataset: Dataset }) {
  const ds = useMemo(() => withTextGroupChannels(dataset), [dataset]);
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const showLegend = useApp((s) => s.showLegend);
  const st = useStatStage({
    active: ds, yKeys: null, xKey: null, seriesOrder: null, seed: null, onSeedConsumed: noSeedConsumed,
    picks: panel.stat?.picks ?? null,
  });
  return (
    <div data-testid="stat-panel-cell" title={STAT_PANEL_TIP} style={{ position: "absolute", inset: 0 }}>
      <StatStagePlot draw={st.draw} drawFacets={null} theme={theme} accent={accent} sel={null} right={0} errorNote={st.errorNote} showLegend={showLegend} />
      {st.error && (
        <div className="qzk-ds-meta" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", padding: 12 }}>
          {st.error}
        </div>
      )}
    </div>
  );
}
