// A panel's stable identity on an imported page, one string for every per-panel record: its row window
// (`PlotView.panelRowRanges`, lib/panelRowRanges.ts) and its own view (`PlotView.panelViews`, lib/panelViews.ts).
// Pure leaf: no store, no React.

import type { SpatialPanel } from "./multipanel";

const FIG = "fig:";
const IDX = "idx:";

/** The panel's stable identity (P3): its first `sourceFigureIds` entry, else its position on the page, then the sheet it is
 *  drawn from. A key is never attached to another panel by position. */
export function panelRangeKey(panel: SpatialPanel, index: number): string {
  const first = panel.sourceFigureIds?.[0];
  return `${first !== undefined ? FIG + first : IDX + index}@${panel.datasetId}`;
}

/** Does `key` belong to a panel of the worksheet `datasetId`? (The shift of a row operation on that sheet.) */
export const keyIsOnSheet = (key: string, datasetId: string): boolean => key.endsWith(`@${datasetId}`);

