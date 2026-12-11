// Thin store-bound hook over lib/libraryHierarchy (LIBRARY_WORKBOOK_UX_PLAN
// PR C) — the replacement for the retired useLibraryTree.ts. Builds the one
// canonical hierarchy (folders, workbooks, worksheets, and every artifact
// kind) and flattens it to visible rows using the combined folder + workbook
// expansion state. Memoized like the old hook.

import { useEffect, useMemo, useState } from "react";

import {
  buildLibraryHierarchy,
  flattenLibraryHierarchy,
  expandedKeySet,
  type FlatLibraryNode,
  type LibraryHierarchy,
} from "../../lib/libraryHierarchy";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { useApp } from "../../store/useApp";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";

export interface LibraryHierarchyModel {
  hierarchy: LibraryHierarchy;
  rows: FlatLibraryNode[];
}

/** Build the hierarchy once for renderers that need both the complete model
 * and the disclosure-filtered tree rows (Details and Tree respectively). */
export function useLibraryHierarchyModel(): LibraryHierarchyModel {
  const folders = useApp((s) => s.folders);
  const workbooks = useApp((s) => s.workbooks);
  const datasets = useApp((s) => s.datasets);
  const analysisResults = useApp((s) => s.analysisResults);
  const originFigures = useApp((s) => s.originFigures);
  const editableFigures = useApp((s) => s.editableFigures);
  const publicationFigures = useApp((s) => s.figureDocs);
  const pages = useApp((s) => s.pages);
  const reports = useApp((s) => s.reports);
  const expandedFolders = useApp((s) => s.expandedFolders);
  const expandedWorkbookIds = useLibraryStore((s) => s.expandedWorkbookIds);
  const expandedOriginGroupIds = useLibraryStore((s) => s.expandedOriginGroupIds);

  const showHidden = useLibraryStore((s) => s.showHiddenData);
  // Origin data-only books stay out of the tree unless shown (lib/originDataOnly.ts, lazy: only a project that has one pays for it)
  const [hide, setHide] = useState<typeof import("../../lib/originDataOnly").hideDataOnly | null>(null);
  const hasHidden = !showHidden && datasets.some((d) => d.data.metadata?.origin_data_only === true);
  useEffect(() => {
    if (hasHidden) void runLazy("Loading hidden data filter…", () => import("../../lib/originDataOnly")).then(
        (m) => setHide(() => m.hideDataOnly),
        onLoadFailure,
      );
  }, [hasHidden]);

  const hierarchy = useMemo(() => {
    const built = buildLibraryHierarchy({
        folders,
        workbooks,
        datasets,
        analysisResults,
        originFigures,
        editableFigures,
        publicationFigures,
        pages,
        reports,
      });
    return hasHidden && hide ? hide(built, workbooks, datasets) : built;
  }, [folders, workbooks, datasets, analysisResults, originFigures, editableFigures, publicationFigures, pages, reports, hasHidden, hide]);

  const expandedKeys = useMemo(
    () => expandedKeySet(expandedFolders, expandedWorkbookIds, expandedOriginGroupIds),
    [expandedFolders, expandedWorkbookIds, expandedOriginGroupIds],
  );

  const rows = useMemo(() => flattenLibraryHierarchy(hierarchy, expandedKeys), [hierarchy, expandedKeys]);
  return useMemo(() => ({ hierarchy, rows }), [hierarchy, rows]);
}

/** Compatibility hook for the tree harness and small consumers that only
 * need visible rows. Library.tsx uses useLibraryHierarchyModel so it does not
 * build the canonical hierarchy twice when Details is available. */
export function useLibraryHierarchyRows(): FlatLibraryNode[] {
  return useLibraryHierarchyModel().rows;
}
