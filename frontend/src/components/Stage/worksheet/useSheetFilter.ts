// The worksheet's ONE filter, as the filter bar edits it. Two lists share the bar:
//  - `saved`: the dataset's own filter (`Dataset.filter`, the Data filter window's). Plots, fits, statistics and exports follow it.
//    One undo step per edit; the grid greys the rows it drops.
//  - `view`: conditions that only look (session state, as the old bar was): the rows they drop leave the grid and nothing else
//    reads them. Reset on a sheet switch, never saved.
// A condition typed in the bar starts as "view only"; moving it to the saved list is an explicit click the bar words out.

import { useCallback, useEffect, useState } from "react";

import { addEntry, asPlain, type Join, removeEntry, replaceEntry, toggleEntry } from "../../../lib/filterEdit";
import "../../../lib/filterEngine"; // registers the condition engine with the plot path (lib/datafilter.ts)
import type { ColumnFilter, DataFilter, Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

export type FilterList = "saved" | "view";

export interface SheetFilter {
  saved: DataFilter;
  view: ColumnFilter[];
  add: (entry: ColumnFilter, join: Join, to: FilterList) => void;
  replace: (list: FilterList, i: number, entry: ColumnFilter) => void;
  remove: (list: FilterList, i: number) => void;
  toggle: (list: FilterList, i: number) => void;
  /** Move entry `i` from one list to the other (view only <-> plots, fits and statistics). */
  move: (from: FilterList, i: number) => void;
  clear: () => void;
}

const NONE: DataFilter = [];

export function useSheetFilter(ds: Dataset): SheetFilter {
  const [view, setView] = useState<ColumnFilter[]>([]);
  const id = ds.id;
  // Column numbers mean other columns on another sheet: the view-only list goes with the sheet it was typed on.
  useEffect(() => setView([]), [id]);
  const saved = ds.filter ?? NONE;
  const endHistoryRun = useApp((s) => s.endHistoryRun);
  const setDatasetFilter = useApp((s) => s.setDatasetFilter);
  const clearDatasetFilter = useApp((s) => s.clearDatasetFilter);

  /** One edit of the saved filter = one undo step (consecutive edits do not fold into one). */
  const commit = useCallback(
    (next: DataFilter) => {
      endHistoryRun();
      setDatasetFilter(id, next);
      endHistoryRun();
    },
    [id, endHistoryRun, setDatasetFilter],
  );
  const listOf = (l: FilterList): DataFilter => (l === "saved" ? saved : view);
  const write = (l: FilterList, next: DataFilter) => (l === "saved" ? commit(next) : setView(next));

  return {
    saved,
    view,
    add: (entry, join, to) => write(to, addEntry(listOf(to), entry, join)),
    replace: (l, i, entry) => write(l, replaceEntry(listOf(l), i, entry)),
    remove: (l, i) => write(l, removeEntry(listOf(l), i)),
    toggle: (l, i) => write(l, toggleEntry(listOf(l), i)),
    move: (from, i) => {
      const entry = listOf(from)[i];
      if (!entry) return;
      const to: FilterList = from === "saved" ? "view" : "saved";
      // Both lists change; the saved one is the edit that can reach the plots, so it is the one step on the undo stack.
      if (to === "saved") {
        setView(removeEntry(view, i));
        commit(addEntry(saved, asPlain(entry), "and"));
      } else {
        commit(removeEntry(saved, i));
        setView(addEntry(view, asPlain(entry), "and"));
      }
    },
    clear: () => {
      setView([]);
      if (saved.length) {
        endHistoryRun();
        clearDatasetFilter(id);
      }
    },
  };
}
