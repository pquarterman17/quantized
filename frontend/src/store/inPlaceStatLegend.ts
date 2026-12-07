// Type-in-place editing of a legend row on the Statistics stage's canvas (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"). A
// multi-series bar chart names its bars by `PlotView.seriesLabels` (channel -> caption), the field the Legend popup and the line
// plot's legend rename write, so a row typed here is that same one-undo-step override (`setSeriesLabel`). The other statistics
// legends name groups by the data's own levels: those are renamed in the Level order panel, and a double-click says so.

import { openFigureDialog } from "./figureDialogs";
import { openInPlaceText } from "./inPlaceText";
import { toast } from "./toasts";
import { useApp } from "./useApp";
import type { DataStruct } from "../lib/types";
import type { DrawnText } from "./inPlaceStat";

/** A bar legend row's series: the channel whose caption it is, and the column's own name (what the row reads with no rename). */
export type StatLegendRow = { channel: number; fallback: string };

/** The rows of a bar chart's legend: one per series channel, with the column's own name as what the row reads without a rename. */
export function barLegendRows(channels: readonly number[], columns: readonly { index: number; label: string }[]): StatLegendRow[] {
  return channels.map((channel) => ({ channel, fallback: columns.find((c) => c.index === channel)?.label ?? `col ${channel}` }));
}

/** What the stage's canvas texts are renamed through: the facet column's levels (panel titles) and a bar chart's series (legend rows). */
export function statEditSources(active: { id: string; data: DataStruct } | null, st: { mode: string; facetCol: number | null; barValueChannels?: readonly number[]; columns: readonly { index: number; label: string }[] }) {
  return {
    facetSource: active && st.facetCol != null ? { datasetId: active.id, col: st.facetCol, data: active.data } : null,
    legendRows: st.mode === "bar" && st.barValueChannels ? barLegendRows(st.barValueChannels, st.columns) : undefined,
  };
}

export const LEVEL_LEGEND_NOTICE = "This legend names the groups of a text column. Rename a level in the Level order panel.";

/** Open the box over the drawn legend row `t` (its box in client px); `rows[t.index]` is its series, absent where the legend is not a bar's. */
export function editStatLegendRow(t: Extract<DrawnText, { kind: "legend" }>, rows: readonly StatLegendRow[] | undefined): void {
  const row = rows?.[t.index];
  if (!row) {
    toast(LEVEL_LEGEND_NOTICE, "info");
    return;
  }
  openInPlaceText({
    box: t.box,
    text: t.text,
    label: `Legend label for ${row.fallback}`,
    font: { size: Math.max(10, t.box.height - 4) },
    // The typed name equal to the column's own is no rename: the override is cleared, so the row follows its data again.
    onCommit: (typed) => useApp.getState().setSeriesLabel(row.channel, typed.trim() === row.fallback ? "" : typed),
    onMore: () => openFigureDialog({ kind: "legend" }),
  });
}
