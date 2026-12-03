// The Tree's page grouping, bound to the store (lib/libraryPages.ts has the rule and the why). Lazy with
// LibraryTree. Expansion is the session-only `expandedOriginGroupIds` list; a page starts collapsed.

import { useEffect, useMemo, useRef } from "react";

import type { FlatLibraryNode, LibraryNode } from "../../lib/libraryHierarchy";
import { groupPageRows, pageGroupId } from "../../lib/libraryPages";
import { getLibraryState, useLibraryStore } from "../../store/hooks/useLibraryStore";

/** Open or close the page whose row `node` is. */
export function togglePage(node: LibraryNode): void {
  getLibraryState().toggleOriginGroupExpanded(pageGroupId(node.entityId));
}

/** Selecting a layer that a collapsed page hides opens that page (shared by the Tree and Details). `hidden` maps
 *  a layer's entry id to its page id. */
export function useRevealHiddenLayer(hiddenLayers: ReadonlyMap<string, string>): void {
  const selected = useLibraryStore((s) => (s.librarySelection?.kind === "origin-figure" ? s.librarySelection.id : null));
  const hidden = useRef(hiddenLayers);
  hidden.current = hiddenLayers;
  useEffect(() => {
    const page = selected == null ? undefined : hidden.current.get(selected);
    if (page && !getLibraryState().expandedOriginGroupIds.includes(page)) getLibraryState().toggleOriginGroupExpanded(page);
  }, [selected]);
}

/** The Tree's rows with each multi-layer page regrouped into one row. Selecting a layer a collapsed page is
 *  hiding (Show in Library, a restored selection) opens that page, so the selected row is always on screen.
 *  Only a CHANGE of selection does it: collapsing a page over a selected layer is the user's own choice. */
export function usePageRows(rows: FlatLibraryNode[]): FlatLibraryNode[] {
  const open = useLibraryStore((s) => s.expandedOriginGroupIds);
  const grouped = useMemo(() => groupPageRows(rows, new Set(open)), [rows, open]);
  useRevealHiddenLayer(grouped.hidden);
  return grouped.rows;
}
