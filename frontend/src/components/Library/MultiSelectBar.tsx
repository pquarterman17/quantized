// The selection bar: "N selected" and the commands for all of them, pinned at the
// foot of the Library whenever two or more rows are selected.
//
// It defines no command of its own. Overlay, Combine and Delete are the shared
// dataset registry's entries (lib/contextActions) and Add to graph is the row
// menu's; the bar only shortens the text (`as`), and the full name -- or the
// reason a command is off -- is the button's tooltip. So a rename or a new rule
// there reaches the bar. Move / Tag / Export are the row menu's functions
// (lib/bulkLibraryActions).

import { useLayoutEffect, useRef } from "react";

import { addToGraphBlock } from "../../lib/addToGraph";
import { exportSelection, moveSelectionDialog, tagSelectionDialog } from "../../lib/bulkLibraryActions";
import { datasetCombineSeparateActions } from "../../lib/combineSeparateActions";
import { buildMenuItems, type ContextAction, type DatasetActionTarget } from "../../lib/contextActions";
import { datasetMultiSelectActions, datasetRemoveActions } from "../../lib/datasetContextActions";
import { askParams } from "../overlays/ParamDialog";
import { useApp } from "../../store/useApp";
import { addToGraphItem } from "./datasetRowMenu";
import { revealAboveFoot } from "./revealRow";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { Button } from "../primitives/ButtonSelect";

/** One menu entry as a button under a shorter name. */
function CommandButton({ item, as }: { item: ContextMenuItem | undefined; as: string }) {
  if (!item || !("run" in item)) return null;
  const name = typeof item.label === "string" ? item.label : as;
  return (
    <Button size="sm" onClick={item.run} title={name} disabled={item.disabled} disabledReason={item.disabled && (item.title ?? false)}>
      {as}
    </Button>
  );
}

export default function MultiSelectBar() {
  const selectedIds = useApp((s) => s.selectedIds);
  const n = selectedIds.length;
  // The pinned bar must not hide the row just selected: then, and only then,
  // scroll by what it covers.
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = bar.current?.ownerDocument.activeElement?.closest("[data-ds-id]");
    if (row && bar.current) revealAboveFoot(row);
  }, [selectedIds]);
  useApp(() => addToGraphBlock(selectedIds)); // re-render as "Add to graph" turns on or off
  const first = useApp((s) => s.datasets.find((d) => d.id === selectedIds[0]));
  if (n < 2 || !first) return null;

  const target: DatasetActionTarget = {
    dataset: first, active: false, selected: true, selectedIds,
    canMoveUp: false, canMoveDown: false, onRename: () => {}, onAddTag: () => {},
  };
  const command = (from: ContextAction<DatasetActionTarget>[], id: string) => buildMenuItems(from.filter((a) => a.id === id), target)[0];
  const onClear = () => {
    // The bar goes away with the focus in it: hand it to the list's current row.
    const row = bar.current?.closest(".qzk-library")?.querySelector<HTMLElement>(":is([role='treeitem'], tbody tr)[tabindex='0']");
    useApp.getState().selectIds([]);
    row?.focus({ preventScroll: true });
  };

  return (
    <div className="qzk-multiselect-bar" ref={bar} role="group" aria-label="Selected rows">
      <span className="qzk-multiselect-count">{n} selected</span>
      <CommandButton as="Overlay" item={command(datasetMultiSelectActions, "dataset.plotSelectedTogether")} />
      <CommandButton as="Add to graph" item={addToGraphItem(selectedIds)} />
      <Button size="sm" onClick={() => void moveSelectionDialog(askParams, [...selectedIds])}>
        Move
      </Button>
      <Button size="sm" onClick={() => void tagSelectionDialog(askParams, [...selectedIds])}>
        Tag
      </Button>
      <Button size="sm" onClick={() => exportSelection(selectedIds)}>
        Export
      </Button>
      <CommandButton as="Combine into workbook" item={command(datasetCombineSeparateActions, "dataset.combine")} />
      <CommandButton as="Delete" item={command(datasetRemoveActions, "dataset.removeSelected")} />
      <Button size="sm" onClick={onClear}>
        Clear
      </Button>
    </div>
  );
}
