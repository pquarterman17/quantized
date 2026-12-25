// Compact multi-select action bar (GUI_INTERACTION_PLAN #13 sub-item 3):
// "N selected · Plot · Move · Tag · Export · Combine · Clear", shown at the
// top of the Library panel whenever >=2 rows are selected. Every action
// reuses an EXISTING bulk operation — nothing here is a new primitive:
//   - Plot    -> plotSelectedTogether(ids) (UX8-C): ONE live graph with a
//                legend, the SAME "Overlay in one plot" the row menu and the
//                palette run. The composite panel window it used to open
//                (no legend, a concatenated Y title) stays reachable as
//                "Panel: overlay (separate scales)".
//   - Add to graph / Move / Tag / Export / Delete -> the same functions the multi-selection row menu runs
//                (lib/addToGraph, lib/bulkLibraryActions, lib/datasetRemoval).
//   - Combine -> openCombineDialog (PR J slice 2, L0.32-L0.34) — the SAME
//                dialog the workbook row's "Combine…" and the row menu's
//                "Combine N selected…" (lib/combineSeparateActions.ts) open,
//                seeded with the whole bar selection; the dialog itself is
//                where the user chooses/confirms exactly which land in the
//                new workbook.
//   - Clear   -> selectIds([]) (the same primitive selectFolderContents/
//                bulk-select already use, just emptied).

import { useLayoutEffect, useRef } from "react";

import { addToCurrentGraph } from "../../lib/addToGraph";
import { exportSelection, moveSelectionDialog, tagSelectionDialog } from "../../lib/bulkLibraryActions";
import { requestDatasetRemoval } from "../../lib/datasetRemoval";
import { plotSelectedTogether } from "../../lib/plotSelectedTogether";
import { askParams } from "../overlays/ParamDialog";
import { useApp } from "../../store/useApp";
import { openCombineDialog } from "../../store/combineDialog";
import { Button } from "../primitives/ButtonSelect";

export default function MultiSelectBar() {
  const selectedIds = useApp((s) => s.selectedIds);
  const n = selectedIds.length;
  // The pinned bar must not hide the row just selected: then, and only then,
  // scroll by what it covers.
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = document.activeElement?.closest("[data-ds-id]");
    const panel = bar.current?.closest(".qzk-library");
    if (!row || !panel) return;
    const covered = row.getBoundingClientRect().bottom - bar.current!.getBoundingClientRect().top;
    if (covered > 0) panel.scrollTop += covered + 2;
  }, [selectedIds]);
  if (n < 2) return null;

  const onPlot = () => void plotSelectedTogether([...selectedIds]);
  const onMove = () => void moveSelectionDialog(askParams, [...selectedIds]);
  const onTag = () => void tagSelectionDialog(askParams, [...selectedIds]);
  const onExport = () => exportSelection(selectedIds);

  // PR J slice 2 (L0.32-L0.34): same discoverable-from-the-multi-selection
  // entry point as Plot/Move/Tag/Export above — the dialog itself (not this
  // bar) is where the user chooses/confirms exactly which of these land in
  // the new workbook.
  const onCombine = () => openCombineDialog({ workbookIds: [], worksheetIds: [...selectedIds] });

  const onClear = () => useApp.getState().selectIds([]);

  return (
    <div className="qzk-multiselect-bar" ref={bar}>
      <span className="qzk-multiselect-count">{n} selected</span>
      <Button size="sm" onClick={onPlot} title="Overlay the selection in one graph, with a legend">
        Plot
      </Button>
      <Button size="sm" onClick={() => addToCurrentGraph(selectedIds)} title="Add the selection's curves to the focused graph">
        Add to graph
      </Button>
      <Button size="sm" onClick={onMove}>
        Move
      </Button>
      <Button size="sm" onClick={onTag}>
        Tag
      </Button>
      <Button size="sm" onClick={onExport}>
        Export
      </Button>
      <Button size="sm" onClick={onCombine} title="Put the selected worksheets together in one new workbook">
        Combine into workbook
      </Button>
      <Button size="sm" onClick={() => requestDatasetRemoval(selectedIds)} title="Delete the selected items (to the Trash)">
        Delete
      </Button>
      <Button size="sm" onClick={onClear}>
        Clear
      </Button>
    </div>
  );
}
