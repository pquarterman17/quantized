// Keyboard model of the Analysis Center's cross-scope search: a combobox whose
// DOM focus stays in the search field while ArrowUp/Down move an "active"
// result through BOTH groups (Tools, then Saved results) and Enter opens it.
// The active result is remembered by KEY, not index, so a result that moves
// (availability changes, the map gate resolves) keeps the highlight.

import { useMemo, useState, type KeyboardEvent } from "react";

import type { AnalysisTool } from "../../../lib/analysisCenter";
import { searchAnalysisResults, searchAnalysisTools } from "../../../lib/analysisCenterSearch";
import type { AnalysisResult } from "../../../lib/analysisResult";
import { searchSavedSheets, type SavedSheetHit } from "../../../lib/analysisCenterSavedSheets";
import type { Dataset } from "../../../lib/types";
import { openAnalysisSheet } from "../../../store/analysisSheetOpen";

export type SearchItem =
  | { key: string; kind: "tool"; tool: AnalysisTool }
  | { key: string; kind: "result"; result: AnalysisResult }
  /** A curve fit or fit report sheet with no catalog result: opened like the Library opens its worksheet. */
  | { key: string; kind: "sheet"; hit: SavedSheetHit };

interface Options {
  tools: readonly AnalysisTool[];
  results: readonly AnalysisResult[];
  datasets: readonly Dataset[];
  activeId: string | null;
  query: string;
  onLaunch: (toolId: string) => void;
  onOpenResult: (resultId: string) => void;
  onClear: () => void;
}

export function useAnalysisSearch({ tools, results, datasets, activeId, query, onLaunch, onOpenResult, onClear }: Options) {
  const searching = query.trim().length > 0;
  const [picked, setPicked] = useState<{ query: string; key: string } | null>(null);
  const toolItems = useMemo<SearchItem[]>(
    () => (searching ? searchAnalysisTools(tools, query).map((tool) => ({ key: `tool:${tool.action.id}`, kind: "tool", tool })) : []),
    [searching, tools, query],
  );
  const resultItems = useMemo<SearchItem[]>(
    () => (searching ? searchAnalysisResults(results, datasets, query, activeId).map((result) => ({ key: `result:${result.id}`, kind: "result", result })) : []),
    [searching, results, datasets, query, activeId],
  );
  const sheetItems = useMemo<SearchItem[]>(
    () => (searching ? searchSavedSheets(datasets, results, query).map((hit) => ({ key: `sheet:${hit.dataset.id}`, kind: "sheet", hit })) : []),
    [searching, datasets, results, query],
  );
  const savedItems = useMemo(() => [...resultItems, ...sheetItems], [resultItems, sheetItems]);
  const items = useMemo(() => [...toolItems, ...savedItems], [toolItems, savedItems]);
  // A new query starts at its best match; the same query keeps the user's place.
  const activeIndex = Math.max(0, items.findIndex((item) => picked?.query === query && item.key === picked.key));

  const open = (item: SearchItem | undefined): void => {
    if (!item) return;
    if (item.kind === "tool") onLaunch(item.tool.action.id);
    else if (item.kind === "result") onOpenResult(item.result.id);
    else openAnalysisSheet(item.hit.dataset.id);
  };
  const move = (to: number): void => {
    const item = items[(to + items.length) % items.length];
    if (item) setPicked({ query, key: item.key });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (!searching) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length > 0) move(activeIndex + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      open(items[activeIndex]);
    } else if (event.key === "Escape") {
      // One Escape clears the search (restoring the prior tab); the next goes back.
      event.preventDefault();
      event.stopPropagation();
      onClear();
    }
  };

  return {
    searching,
    toolItems,
    resultItems: savedItems,
    items,
    activeIndex,
    onKeyDown,
    open,
    activate: (item: SearchItem) => setPicked({ query, key: item.key }),
  };
}
