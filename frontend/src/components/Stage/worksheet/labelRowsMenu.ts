// The "Label rows" submenu (corner "#" menu and column header menu): which rows under the column names the sheet shows, and
// their order. View only, one undo step per click. Pure builder over lib/labelRowsView.ts and store/worksheetLabelRows.ts.

import { availableLabelRows, shownLabelRows } from "../../../lib/labelRowsView";
import type { Dataset } from "../../../lib/types";
import { moveLabelRow, setLabelRows, toggleLabelRow } from "../../../store/worksheetLabelRows";
import type { ContextMenuItem } from "../../overlays/ContextMenu";

export function labelRowItems(ds: Dataset): ContextMenuItem[] {
  const shown = shownLabelRows(ds);
  const on = new Set(shown.rows.map((r) => r.key));
  const lines = shown.rows.filter((r) => r.placement === "line");
  const body: ContextMenuItem[] = [
    ...availableLabelRows(ds).map((r): ContextMenuItem => ({ label: r.name, checked: on.has(r.key), run: () => toggleLabelRow(ds.id, r.key) })),
    ...(lines.length > 1
      ? ([
          { separator: true },
          { header: "Order" },
          ...lines.map((r, i): ContextMenuItem => ({
            label: r.name,
            submenu: [
              { label: "Move up", disabled: i === 0, run: () => moveLabelRow(ds.id, r.key, -1) },
              { label: "Move down", disabled: i === lines.length - 1, run: () => moveLabelRow(ds.id, r.key, 1) },
            ],
          })),
        ] as ContextMenuItem[])
      : []),
    { separator: true },
    { label: "Default rows", disabled: ds.labelRows === undefined, title: "Show the header as it was before the rows were chosen", run: () => setLabelRows(ds.id, null) },
  ];
  // Origin's right-click on the header > Sparklines: one tiny line per column, from its own values (the "Sparkline" label row, switched in one click).
  const spark: ContextMenuItem = { label: "Sparklines", checked: on.has("spark"), title: "Draw a tiny line of each column under its name (this sheet only; the same row as Label rows > Sparkline)", run: () => toggleLabelRow(ds.id, "spark") };
  return [spark, { label: "Label rows", title: "Choose which rows show under the column names, and their order (this sheet only)", submenu: body }];
}
