// The worksheet set: the same actions the sheet's own toolbar has, in fixed places. A selection never adds or removes
// a control here; the ones that need it are disabled and say what to select.
//
// Collapse order: Masked rows, Selected rows, Look, Cells, Columns, Set as, Statistics, Rows, Sort and Filter. The
// formula field, Undo, Redo, Plot, Copy, Export and Layout stay; the field itself narrows first.

import { useContext, useEffect, useState } from "react";

import * as G from "../../lib/glyphs";
import { BarWindow } from "../../lib/barPlacement";
import { effectiveDesignations } from "../../lib/columnmeta";
import { editRefusalNotice, isRederived } from "../../lib/rederived";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { SET_AS_CHOICES } from "../../lib/setAsChoices";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import type { ContextMenuItem } from "../overlays/contextMenuTypes";
import { columnViewItems } from "../Stage/worksheet/columnViewMenu";
import { FORMULA_HELP } from "../Stage/worksheet/formulaHelp";
import { lookItems } from "../Stage/worksheet/lookMenu";
import { lookTargetOf, type LookSelection } from "../Stage/worksheet/lookScope";
import { requestSheetFilter } from "../Stage/worksheet/sheetFilterRequest";
import { sheetViewItems } from "../Stage/worksheet/sheetViewItems";
import { useCellLooks } from "../Stage/worksheet/useCellLooks";
import { rowSelectionGroup } from "../Stage/worksheet/WorksheetRowSelectionGroup";
import type { WorksheetToolbarProps } from "../Stage/worksheet/WorksheetToolbar";
import ActionBarRow from "./ActionBarRow";
import { BarButton } from "./BarControls";
import type { FitStep } from "./barFit";
import type { BarButtonSpec, BarGroup, BarMenuSpec } from "./barTypes";
import { historyGroup, useLayoutGroup } from "./layoutMenu";
import { commandState, useBarCommands } from "./useBarCommands";
import { useBarTitle } from "./useBarTitle";

const STEPS: readonly FitStep[] = [
  { id: "formula", to: "compact" }, { id: "masked", to: "more" }, { id: "chosen", to: "more" }, { id: "look", to: "more" }, { id: "cells", to: "more" },
  { id: "columns", to: "more" }, { id: "setas", to: "more" }, { id: "stats", to: "more" }, { id: "rows", to: "more" }, { id: "order", to: "more" },
];
const NO_COLUMN = "Select a column first: click its header";
const NO_ROW = "Select rows first: click their row numbers";
const NO_CELL = "Select a cell first";

function sortSheet(ds: Dataset): void {
  void runLazy("Loading the worksheet tools…", () => Promise.all([import("../Stage/worksheet/worksheetDialogs"), import("../Stage/worksheet/textColumns")])).then(
    ([dialogs, text]) => dialogs.sortWorksheetDialog(ds, String(ds.data.metadata?.["x_column_name"] ?? "X"), text.worksheetTextColumns(ds.data, ds.pending)),
    onLoadFailure,
  );
}

type Props = Omit<WorksheetToolbarProps, "look"> & { look: { ds: Dataset; selection: LookSelection } };

export default function WorksheetBar(p: Props) {
  const { ds, selection } = p.look;
  const ref = useContext(BarWindow);
  const cmd = useBarCommands();
  useApp(commandState);
  const layout = useLayoutGroup(cmd, false);
  const name = useBarTitle(ref);
  const [errors, setErrors] = useState(false);
  const looks = useCellLooks(ds.data.metadata);
  const lookTarget = lookTargetOf(selection);
  const columns = p.columnView?.selected ?? [];
  const locked = isRederived(ds) ? editRefusalNotice(ds) : null;

  const button = (id: string, label: string, run: () => void, extra: Partial<BarButtonSpec> = {}): BarButtonSpec => ({ type: "button", id, name: label, run, ...extra });
  const menu = (id: string, label: string, items: () => ContextMenuItem[], extra: Partial<BarMenuSpec> = {}): BarMenuSpec => ({ type: "menu", id, name: label, text: label, items, ...extra });
  const item = (label: string, run: () => void, title?: string): ContextMenuItem => ({ label, run, title });

  // The bar has no room for the reason, at any width: the status line says it (a live region, so it is read out too).
  const setStatus = useApp((s) => s.setStatus);
  useEffect(() => { if (p.addRefusal) setStatus(p.addRefusal, "warn"); }, [p.addRefusal, setStatus]);

  const addOff = p.addColumnPending ? "Adding the column" : (p.addRefusal ?? (p.formula.trim() ? null : "Type a formula first, for example 2*A + sqrt(B)"));
  const add = () => { if (!addOff) p.onAddColumn(errors); };
  const formula = (small: boolean) => (
    <span className={`qzk-bar-formula${small ? " small" : ""}`}>
      <span aria-hidden="true">ƒx</span>
      <input
        className="qz-input formula" aria-label="Formula" aria-invalid={p.addRefusal ? true : undefined} placeholder="2*A + sqrt(B)"
        title={`${p.addRefusal ? `${p.addRefusal}\n\n` : ""}Columns: ${p.vars}\n\n${FORMULA_HELP}`}
        value={p.formula} onChange={(e) => p.setFormula(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }}
      />
      <input className="qz-input name" aria-label="New column name" placeholder="column name" title="The new column's name; blank uses the formula" value={p.colName} onChange={(e) => p.setColName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
      <BarButton spec={button("errors", "± errors", () => setErrors(!errors), { text: "±", pressed: errors, desc: "Also add a bound σ column (first-order)" })} />
      <BarButton spec={button("add-column", "Add column", add, { text: "Add column", off: addOff, desc: "Add the formula as a new column" })} />
    </span>
  );
  const node = (small: boolean): BarGroup["controls"] => [{ type: "node", id: "formula", node: formula(small), items: () => [] }];

  const setAs = (): ContextMenuItem[] => {
    const now = effectiveDesignations(ds.data, ds.columnDesignations);
    return SET_AS_CHOICES.map(([designation, label]) => ({
      label, checked: columns.length > 0 && columns.every((c) => now[c] === designation),
      run: () => void runLazy("Loading Set As…", () => import("../../store/columnDesignationActions")).then((m) => columns.forEach((c) => m.setColumnDesignation(ds.id, c, designation)), onLoadFailure),
    }));
  };
  const cells = (): ContextMenuItem[] => [
    item("Copy block", p.blockOps.copyBlock, "Copy the selected block (no header, pastes back cleanly)"), item("Cut", p.blockOps.cutBlock), item("Paste", p.blockOps.pasteBlock),
    item("Fill down", p.blockOps.fillDown, "Copy the top selected row down the rest of the selection"), item("Clear", p.blockOps.clearBlock),
  ];
  const noRows = p.blockOps.hasRows ? null : NO_ROW;
  const chosen = () => rowSelectionGroup(p).items;
  const view = p.columnView;
  const lookRows = (): ContextMenuItem[] => { const first = lookItems(ds, lookTarget, looks.map)[0]; return first && "submenu" in first ? first.submenu : []; };

  const groups: BarGroup[] = [
    historyGroup(cmd),
    { id: "formula", label: "Formula", controls: node(false), compact: node(true) },
    {
      id: "rows", label: "Rows", controls: [
        button("insert-rows", "Insert rows", p.blockOps.insertRows, { glyph: G.actionAddRows, off: noRows, desc: "Insert blank rows above the selection" }),
        button("delete-rows", "Delete rows", p.blockOps.deleteRows, { glyph: G.actionDeleteRows, off: noRows, desc: "Delete the selected rows; Undo brings them back" }),
      ],
    },
    {
      id: "order", label: "Sort and filter", controls: [
        { ...button("sort", cmd.find("sort-worksheet")?.label ?? "Sort…", () => sortSheet(ds), { text: "Sort", off: locked, desc: "Reorder the rows by one or more columns" }) },
        button("filter", "Filter rows", () => requestSheetFilter(ref), { text: "Filter", desc: "Add a condition: show only the rows that match" }),
      ],
    },
    { id: "setas", label: "Set as", controls: [menu("set-as", "Set as", setAs, { off: locked ?? (columns.length ? null : NO_COLUMN), desc: "What the selected columns are: X, Y, error, label" })] },
    { id: "stats", label: "Statistics", controls: [button("stats", "Statistics", p.onToggleStats, { glyph: G.toolStats, pressed: p.showStats, desc: "Per-column statistics under the sheet" })] },
    {
      id: "columns", label: "Columns",
      controls: view ? [menu("columns", "Columns", () => [...columnViewItems(view), ...(view.sheet ? sheetViewItems(view.sheet) : [])], {
        pressed: view.hidden.length > 0 || view.frozen > 0, desc: view.hidden.length || view.frozen ? `${view.hidden.length} hidden, ${view.frozen} frozen` : "Hide, show, freeze and size columns",
      })] : [],
    },
    { id: "cells", label: "Cells", controls: [menu("cells", "Cells", cells, { off: p.blockOps.hasBlock ? null : NO_CELL, desc: "Cut, paste, fill and clear the selected cells" })] },
    { id: "look", label: "Look", controls: [menu("look", "Look", lookRows, { off: lookTarget ? null : "Select cells, rows or columns first", desc: "Fill, font colour, bold and alignment (display and Excel only)" })] },
    { id: "chosen", label: "Selected rows", controls: [menu("chosen", p.selectedCount ? `Selected rows (${p.selectedCount})` : "Selected rows", chosen, { text: "Rows", off: p.selectedCount ? null : NO_ROW, desc: "Exclude, keep or extract the selected rows" })] },
    { id: "masked", label: "Masked rows", controls: [button("unmask", "Unmask all rows", p.onUnmaskAll, { text: "Unmask", off: p.maskedCount ? null : "No row is masked", desc: `${p.maskedCount} masked` })] },
  ];

  const noPick = p.selectedColCount ? null : NO_COLUMN;
  const right: BarGroup[] = [
    {
      id: "plot", label: "Plot",
      controls: [{
        type: "split", id: "plot", main: button("plot", "Plot selection", p.onPlotSelection, { text: "Plot", glyph: G.plotLine, off: noPick, desc: "Plot the selected columns" }),
        menu: { type: "menu", id: "plot-as", name: "Plot as", desc: "Add to the graph, Graph Builder, analysis", off: noPick, items: () => [
          item("Plot selection", p.onPlotSelection), item("Add to plot", p.onAddSelectionToPlot), item("Graph Builder", p.onOpenInGraphBuilder), item("Analyze…", p.onAnalyzeSelection), { separator: true }, item("Deselect columns", p.onClearColSelection),
        ] },
      }],
    },
    {
      id: "copy", label: "Copy", controls: [{
        type: "split", id: "copy", main: button("copy", "Copy rows", p.onCopy, { text: "Copy", glyph: G.actionCopyData, desc: "Copy the visible rows to the clipboard (TSV)" }),
        menu: { type: "menu", id: "copy-how", name: "Copy as", desc: "The rows, or the chosen cells in other formats", items: () => [item("Copy rows", p.onCopy), ...cmd.items(["copy-as"])] },
      }],
    },
    {
      id: "export", label: "Export", controls: [{
        type: "split", id: "export", main: button("export", "Export worksheet…", p.onExport, { text: "Export", glyph: G.actionSavePng, desc: "This worksheet, or its selected rows, as CSV, TSV, Excel or PDF" }),
        menu: { type: "menu", id: "export-as", name: "Export as", desc: "This worksheet, or any data", items: () => [item("Export worksheet…", p.onExport), ...cmd.items(["export-data"])] },
      }],
    },
    layout,
  ];
  return <ActionBarRow title={p.plotLinked && ref !== "data" ? `${name} · linked to plot` : name} groups={groups} right={right} steps={STEPS} />;
}
