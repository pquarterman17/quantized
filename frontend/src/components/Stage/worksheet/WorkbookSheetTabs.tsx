// The sheet tabs of a workbook that is not an Origin book (a user-made book, a spreadsheet's sheets, files imported as sheets): the
// tabs, a "+" that adds a sheet, and a right-click menu on a tab to rename, duplicate, move left or right and delete it (plan item 61,
// W33; the actions are the lazy store/sheetActions.ts, each one undo step). A tab click is pure browsing, as an Origin tab.
import { useState } from "react";

import { onTabListKeyDown } from "../../../lib/tabListKeys";
import type { Dataset } from "../../../lib/types";
import { runLazy } from "../../../lib/runLazy";
import { useApp } from "../../../store/useApp";
import ContextMenu, { type ContextMenuItem } from "../../overlays/ContextMenu";
import { askParams } from "../../overlays/ParamDialog";
import { EXTENSION } from "../../../lib/nameTail";
import Icon from "../../primitives/Icon";
import { PLUS } from "../../../lib/glyphPaths";

const actions = () => runLazy("Loading sheets…", () => import("../../../store/sheetActions"));

/** A tab's label: the spreadsheet's own sheet name, else the worksheet's. */
function sheetName(d: Dataset): string {
  const raw = (d.data.metadata as Record<string, unknown> | undefined)?.["sheet_name"];
  return typeof raw === "string" && raw ? raw : d.name.replace(EXTENSION, "");
}

async function rename(d: Dataset): Promise<void> {
  const p = await askParams("Rename sheet", [{ key: "name", label: "Name", type: "text", default: d.name }], { confirmLabel: "Rename" });
  if (p && String(p.name).trim()) (await actions()).renameSheet(d.id, String(p.name));
}

export default function WorkbookSheetTabs({ sheets, datasetId }: { sheets: Dataset[]; datasetId: string }) {
  const [menu, setMenu] = useState<{ x: number; y: number; at: number } | null>(null);
  const itemsFor = (i: number): ContextMenuItem[] => {
    const d = sheets[i];
    return [
      { label: "Rename sheet…", run: () => void rename(d) },
      { label: "Duplicate sheet", run: () => void actions().then((m) => m.duplicateSheet(d.id)) },
      { label: "Move left", disabled: i === 0, run: () => void actions().then((m) => m.moveSheet(d.id, -1)) },
      { label: "Move right", disabled: i === sheets.length - 1, run: () => void actions().then((m) => m.moveSheet(d.id, 1)) },
      { separator: true },
      { label: "Delete sheet", danger: true, run: () => void actions().then((m) => m.deleteSheet(d.id)) },
    ];
  };
  return (
    <div className="qzk-sheet-tablist" role="tablist" aria-label="Workbook sheets" onKeyDown={(e) => onTabListKeyDown(e, false)}>
      {sheets.map((m, i) => {
        const active = m.id === datasetId;
        return (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={`qzk-sheet-tab${active ? " active" : ""}`}
            title={m.name}
            // Pure browsing, as an Origin sheet tab: the worksheet moves, the plot window and the Stage tab stay where they are.
            onClick={() => useApp.setState({ worksheetId: m.id, selectedIds: [m.id], librarySelection: null })}
            onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, at: i }); }}
          >
            <span className="qzk-sheet-tab-num">{i + 1}</span>
            <span className="qzk-sheet-tab-name">{sheetName(m)}</span>
          </button>
        );
      })}
      <button type="button" className="qzk-sheet-tab" aria-label="Add sheet" title="Add a blank sheet to this workbook" onClick={() => void actions().then((m) => m.addSheet(datasetId))}>
        <Icon d={PLUS} />
      </button>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={itemsFor(menu.at)} help={{ label: "workbook sheets", query: "library workbooks" }} onClose={() => setMenu(null)} />}
    </div>
  );
}
