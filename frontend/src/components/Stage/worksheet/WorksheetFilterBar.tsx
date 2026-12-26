// The worksheet's filter bar: the conditions of the ONE filter as chips (see useSheetFilter for its two lists). Conditions typed
// here start as "view only" (the grid hides the rows; plots, fits and statistics are not touched); a click moves one to
// "plots, fits and statistics", the same filter the Data filter window edits. The line at the end always says which rows each
// part of the filter reaches.

import { useContext, useEffect, useState } from "react";

import { type FilterDraft, draftOf, opsFor } from "../../../lib/filterDraft";
import { type Join, hasGroups, inUse } from "../../../lib/filterEdit";
import type { Dataset } from "../../../lib/types";
import { BarWindow } from "../../../lib/barPlacement";
import { onSheetFilterRequest } from "./sheetFilterRequest";
import FilterChips from "./FilterChips";
import FilterCondition from "./FilterCondition";
import { type FilterList, type SheetFilter } from "./useSheetFilter";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../../lib/Icon";
import { PLUS } from "../../../lib/glyphPaths";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

export interface WorksheetFilterBarProps {
  ds: Dataset;
  filter: SheetFilter;
  /** Rows the grid shows, rows the saved filter drops, rows in the sheet. */
  shownCount: number;
  droppedBySaved: number;
  totalCount: number;
  maskedCount: number;
  canExtract: boolean;
  onExtract: () => void;
}

type Open = { kind: "add" } | { kind: "edit"; list: FilterList; i: number } | null;

export default function WorksheetFilterBar({ ds, filter, shownCount, droppedBySaved, totalCount, maskedCount, canExtract, onExtract }: WorksheetFilterBarProps) {
  const [open, setOpen] = useState<Open>(null);
  const barWindow = useContext(BarWindow);
  useEffect(() => onSheetFilterRequest(barWindow, () => setOpen((o) => o ?? { kind: "add" })), [barWindow]); // the Action bar's Filter
  const [join, setJoin] = useState<Join>("and");
  const total = filter.saved.length + filter.view.length;
  const fresh: FilterDraft = { col: -1, op: opsFor(ds, -1)[0], v1: "", v2: "" };
  const savedUsed = inUse(filter.saved).length > 0;
  const viewUsed = inUse(filter.view).length > 0;
  const close = () => setOpen(null);
  const editing = open?.kind === "edit" ? open : null;

  return (
    <div
      data-filter-bar
      style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderBottom: "1px solid var(--border, #333)", flexWrap: "wrap" }}
    >
      <span className="qzk-field-lbl" style={{ margin: 0 }}>filter</span>
      <FilterChips
        ds={ds}
        entries={filter.saved}
        listName="saved"
        editing={editing?.list === "saved" ? editing.i : null}
        onToggle={(i) => filter.toggle("saved", i)}
        onEdit={(i) => setOpen({ kind: "edit", list: "saved", i })}
        onRemove={(i) => filter.remove("saved", i)}
        mode={{ now: "plots and fits", click: "Make this condition view only" }}
        onMove={(i) => filter.move("saved", i)}
      />
      {filter.saved.length > 0 && filter.view.length > 0 && <span className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>|</span>}
      <FilterChips
        ds={ds}
        entries={filter.view}
        listName="view"
        editing={editing?.list === "view" ? editing.i : null}
        onToggle={(i) => filter.toggle("view", i)}
        onEdit={(i) => setOpen({ kind: "edit", list: "view", i })}
        onRemove={(i) => filter.remove("view", i)}
        mode={{ now: "view only", click: "Use this condition in plots, fits and statistics" }}
        onMove={(i) => filter.move("view", i)}
      />
      {open?.kind === "add" && (
        <FilterCondition
          ds={ds}
          initial={fresh}
          join={total > 0 ? join : undefined}
          setJoin={setJoin}
          actions={[
            { label: "Add (view only)", title: "Add the condition: the grid hides the other rows, plots and fits are not changed.", run: (e) => { filter.add(e, join, "view"); close(); } },
            { label: "Add and use in plots and fits", title: "Add the condition to the filter that graphs, fits and statistics follow.", run: (e) => { filter.add(e, join, "saved"); close(); } },
          ]}
          onCancel={close}
        />
      )}
      {editing && (
        <FilterCondition
          key={`${editing.list}${editing.i}`}
          ds={ds}
          initial={draftOf(ds, (editing.list === "saved" ? filter.saved : filter.view)[editing.i]) ?? fresh}
          actions={[{ label: "Apply", title: "Change this condition.", run: (e) => { filter.replace(editing.list, editing.i, e); close(); } }]}
          onCancel={close}
        />
      )}
      {!open && (
        <Button type="button" title="Add a condition on a column." onClick={() => setOpen({ kind: "add" })}>
          <span><Icon d={PLUS} label="Add" /> condition</span>
        </Button>
      )}
      {total > 0 && (
        <Button type="button" title="Delete every condition of the filter." onClick={filter.clear}>
          Clear filter
        </Button>
      )}
      {canExtract && (
        <Button onClick={onExtract}>
          <span>Extract <Icon d={ARROW_RIGHT} /></span>
        </Button>
      )}
      <span className="qzk-ds-meta" data-filter-status style={{ color: "var(--text-faint)" }}>
        {savedUsed ? `Plots, fits and statistics use ${totalCount - droppedBySaved} of ${totalCount} rows` : `${totalCount} rows`}
        {viewUsed ? ` · the grid shows ${shownCount} (view only: plots and fits are not changed)` : ""}
        {hasGroups(filter.saved) ? " · groups joined by or" : ""}
        {maskedCount > 0 ? ` · ${maskedCount} masked` : ""}
      </span>
    </div>
  );
}
