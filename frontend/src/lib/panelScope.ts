// The read side of a popup opened ON ONE PANEL of an imported page (docs/panels_own_contract.md, section 4): the panel's
// resolved values (import, then override) as the view object the Axis popup's pure model already takes
// (`axisDialogModel.axisDraft(view, axis)`), and the same view of the panel as the IMPORT decoded it, so a field that is
// overridden can be shown as such. Pure: the state comes in as an argument. Only the lazy popup chunk imports this.

import { spatialPanelsOf, type Composition } from "./composition";
import type { AxisView } from "./axisDialogModel";
import type { SpatialPanel } from "./multipanel";
import { panelRangeKey } from "./panelKey";
import { suppressedXIndices } from "./panelLayout";
import { ownPanelView, resolveSpatialViews, sharedXRun } from "./panelViews";
import { BLANK_TITLE } from "./sharedAxisTitle";
import type { PlotView } from "./plotview";

/** What a scoped popup needs of the store. */
export type PanelScopeState = Pick<PlotView, "panelViews" | "xFmt" | "yFmt" | "axisLabelStyles" | "showGrid"> & {
  composition: Composition | null;
  datasets: readonly { id: string; name: string }[];
};

export interface PanelCtx {
  key: string;
  index: number;
  /** The panel as the import decoded it. */
  base: SpatialPanel;
  /** The panel as drawn: the import with its override over it. */
  shown: SpatialPanel;
  /** The popup's view of the panel as drawn, and of the import. */
  view: AxisView;
  baseView: AxisView;
  /** The panel hides its X numbers and title because it shares that axis with the panel below (drawn there). */
  sharesX: boolean;
  /** Every panel of the page as drawn, and its key and own view, by index ("Apply to" reads them). */
  resolved: readonly SpatialPanel[];
  /** The same panels with their own views but NO links: what a panel draws when it follows nothing (the "(none)" range of the popup). */
  ownResolved: readonly SpatialPanel[];
  all: { key: string; base: SpatialPanel; own: ReturnType<typeof ownPanelView> }[];
  /** The panels that draw this panel's X axis as one (itself included, in page order): [key, panel as drawn]. */
  run: { key: string; index: number; base: SpatialPanel; own: ReturnType<typeof ownPanelView> }[];
  /** The grid as drawn, and as the page has it. */
  grid: boolean;
  pageGrid: boolean;
  sheet: string | undefined;
  /** The panel's own override, validated. */
  own: ReturnType<typeof ownPanelView>;
  pageFmt: { x: PlotView["xFmt"]; y: PlotView["yFmt"] };
}

function viewOf(p: SpatialPanel, s: PanelScopeState): AxisView {
  const title = (t: string | null | undefined): string => (t === null ? BLANK_TITLE : t ?? "");
  return {
    xScale: p.xLog ? "log" : "linear", yScale: p.yLog ? "log" : "linear", y2Scale: null,
    xLim: p.xLim, yLim: p.yLim, y2Lim: null,
    xStep: p.xStep ?? null, yStep: p.yStep ?? null, y2Step: null,
    xFmt: { ...s.xFmt, ...p.fmt?.x }, yFmt: { ...s.yFmt, ...p.fmt?.y }, y2Fmt: null,
    axisLabelStyles: s.axisLabelStyles, xReversed: false,
    xAxisLabel: title(p.xAxisLabel), yAxisLabel: title(p.yAxisLabel), y2AxisLabel: "",
  };
}

/** The panel `key` of the page in `s`, or null when the page does not hold it (a panel that left, another page). */
export function panelContext(s: PanelScopeState, key: string): PanelCtx | null {
  const panels = spatialPanelsOf(s.composition);
  const index = panels ? panels.findIndex((p, i) => panelRangeKey(p, i) === key) : -1;
  if (!panels || index < 0) return null;
  const base = panels[index];
  const own = ownPanelView(s.panelViews, key);
  const all = resolveSpatialViews(panels, s.panelViews);
  const shown = all[index]; // the import, the panel's own view and its links, as the stage draws it
  return {
    key, index, base, shown, view: viewOf(shown, s), baseView: viewOf(base, s),
    sharesX: suppressedXIndices(all).has(index),
    resolved: all,
    ownResolved: resolveSpatialViews(panels, Object.fromEntries(Object.entries(s.panelViews ?? {}).map(([k, v]) => [k, (({ links: _l, ...rest }) => (void _l, rest))(v ?? {})]))),
    all: panels.map((p, i) => ({ key: panelRangeKey(p, i), base: p, own: ownPanelView(s.panelViews, panelRangeKey(p, i)) })),
    run: sharedXRun(all, index).filter((i) => !all[i].stat).map((i) => ({ key: panelRangeKey(panels[i], i), index: i, base: panels[i], own: ownPanelView(s.panelViews, panelRangeKey(panels[i], i)) })),
    grid: shown.showGrid ?? s.showGrid, pageGrid: s.showGrid,
    sheet: s.datasets.find((d) => d.id === base.datasetId)?.name,
    own, pageFmt: { x: s.xFmt, y: s.yFmt },
  };
}

