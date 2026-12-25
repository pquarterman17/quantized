// Type-in-place editing on the Statistics stage's canvas (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"): the horizontal and
// vertical axis titles, and the tick labels of a group axis made of ONE text column's levels. A title commits through the same
// setter as the X-Y plot's (one undo step, `PlotView.xAxisLabel` / `yAxisLabel`, which the export draws); a tick label renames the
// level's NAME in the column's level table (`store/levelRename`: one undo step, the row codes and the data cells untouched).

import { richFor } from "../lib/richSpans";
import { lookOf } from "../lib/titleLook";
import { onLoadFailure, runLazy } from "../lib/runLazy";
import { openFigureDialog } from "./figureDialogs";
import { openInPlaceText } from "./inPlaceText";
import { toast } from "./toasts";
import { useApp } from "./useApp";
import { RUNS_NOTICE } from "./inPlaceTitles";
import type { InPlaceBox } from "./inPlaceText";
import { editStatLegendRow, type StatLegendRow } from "./inPlaceStatLegend";

/** A text a statistics canvas drew, with the box it occupies (canvas CSS px as the painters note it, client px once resolved). */
export type DrawnText = { kind: "x" | "y"; text: string; box: InPlaceBox } | { kind: "tick"; index: number; text: string; box: InPlaceBox } | { kind: "legend"; index: number; text: string; box: InPlaceBox };
/** What a tick label's level is looked up from: the summary table's dataset and group column, and the drawn slots' keys. */
export type TickSource = { datasetId: string; groupCol?: number | null };

const NAME = { x: "Horizontal axis title", y: "Vertical axis title" } as const;

/** Open the box over the drawn text `t` (its box in client px). `summary` and `slots` identify a tick label's level. */
export function editStatText(t: DrawnText, summary: TickSource | null | undefined, slots: readonly { key?: string }[], legendRows?: readonly StatLegendRow[]): void {
  if (t.kind === "tick") return editTick(t, summary, slots);
  if (t.kind === "legend") return editStatLegendRow(t, legendRows);
  const role = t.kind;
  if (richFor(lookOf(useApp.getState().axisLabelStyles[role]).rich, t.text)) {
    toast(RUNS_NOTICE, "info");
    return void openFigureDialog({ kind: "axis", axis: role });
  }
  const b = t.box; // a vertical title is typed horizontally, in a box centred on it
  openInPlaceText({
    box: role === "y" ? { left: b.left + b.width / 2 - b.height / 2, top: b.top + b.height / 2 - b.width / 2, width: b.height, height: b.width } : b,
    cover: b,
    text: t.text,
    label: NAME[role],
    align: "center",
    font: { size: role === "y" ? t.box.width : t.box.height },
    onCommit: (typed) => void runLazy("Saving the title…", () => import("./axisTitleText")).then((m) => m.setAxisTitleText(role, typed), onLoadFailure),
    onMore: () => openFigureDialog({ kind: "axis", axis: role }),
  });
}

function editTick(t: Extract<DrawnText, { kind: "tick" }>, summary: TickSource | null | undefined, slots: readonly { key?: string }[]): void {
  const key = slots[t.index]?.key;
  const code = key !== undefined && /^-?\d+$/.test(key) ? Number(key) : null; // a single factor's slot key is its level code
  if (!summary || summary.groupCol == null || code === null) {
    toast("Only the levels of one text column are renamed on the graph. Use the Level order panel for this axis.", "info");
    return;
  }
  const { datasetId, groupCol } = summary;
  openInPlaceText({
    box: t.box,
    text: t.text,
    label: `Name of level ${t.text}`,
    align: "center",
    font: { size: Math.max(10, t.box.height) },
    onCommit: (typed) => void runLazy("Renaming the level…", () => import("./levelRename")).then((m) => m.renameLevel(datasetId, groupCol, code, typed), onLoadFailure),
  });
}
