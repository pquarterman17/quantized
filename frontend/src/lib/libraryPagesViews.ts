// The Details table and the Tiles grid, one entry per Origin PAGE (the Tree's rule, `lib/libraryPages.ts`).
//
// The grouping is not decided here: `pageGroups` runs `figureLayerFamily` over the layers that share a parent,
// exactly as the Tree does, so a page is the same set of layers in all three views. Like the Tree's, everything
// here is derived from the hierarchy and never stored; the hierarchy still holds every layer as its own node.
//
// DETAILS keeps the page row as a copy of layer 1's node under a key of its own (`origin-figure:page:<id>`), so
// select, open, the context menu and Delete act on layer 1 as they did on layer 1's row. Expanded, the layer rows
// follow it one level deeper under their own keys, in the manual order and under any sort. Expansion is the
// Tree's own `expandedOriginGroupIds` list, so opening a page in one view opens it in the other.
// SEARCH keeps its promise that a layer's name finds the layer: a page appears when its window name matches OR
// any of its layers does, and the layers that matched are listed under it (the reason it was found).
//
// TILES has no expansion, so a page tile keeps layer 1's own key: selection, the roving tab stop, the close-Tiles
// focus lookup and "Show in Library" need no new key. `leadOf` maps every other layer's key to it, so a layer
// selected in the Tree still highlights its page's tile.

import type { LibraryDetailsRow } from "./libraryDetails";
import type { LibraryNode, LibraryNodeKey } from "./libraryHierarchy";
import { pageGroups, pageKey, pageName, type PageGroup } from "./libraryPages";

type FigureNode = Extract<LibraryNode, { kind: "origin-figure" }>;

/** What a Details page row needs besides its node. */
export interface PageInfo {
  layers: number;
  /** Layer rows follow it (expanded by the user, or, in a search, because layers matched). */
  expanded: boolean;
  /** Layer 1's own key: the key the other views and "Show in Library" know the page by. */
  leadKey: LibraryNodeKey;
  /** In a search: how many layers matched (the rows listed under it). */
  matches?: number;
}

export interface PagedDetails {
  /** The page-level rows in manual order: pages, and every other row. Layer rows are not among them. */
  heads: LibraryDetailsRow[];
  /** The layer rows listed under each page row, by the page row's key. */
  layers: Map<string, LibraryDetailsRow[]>;
  pages: Map<string, PageInfo>;
  /** Layer entry id -> page id, for layers a collapsed page hides (never filled in a search). */
  hidden: Map<string, string>;
}

/** The multi-layer pages among the Details rows, by layer entry id. Depends on the hierarchy only, not on
 *  which pages are open, so it is built once per hierarchy. */
export function detailsPageIndex(rows: readonly LibraryDetailsRow[]): Map<string, PageGroup> {
  const byParent = new Map<LibraryNodeKey | null, LibraryNode[]>();
  for (const { node } of rows) {
    if (node.kind === "origin-figure") byParent.set(node.parentKey, [...(byParent.get(node.parentKey) ?? []), node]);
  }
  const groupOf = new Map<string, PageGroup>();
  for (const siblings of byParent.values()) {
    for (const group of pageGroups(siblings)) for (const layer of group.layers) groupOf.set(layer.entityId, group);
  }
  return groupOf;
}

const nested = (row: LibraryDetailsRow, parentKey: LibraryNodeKey): LibraryDetailsRow => ({
  ...row,
  node: { ...row.node, parentKey, depth: row.node.depth + 1 },
});

/** Regroup the Details rows. `open` is the set of expanded page ids; `matches`, when searching, is the filter,
 *  applied to the page row (by its window name) and to every layer (by its own name). */
export function pageDetailsRows(
  rows: readonly LibraryDetailsRow[],
  groupOf: ReadonlyMap<string, PageGroup>,
  open: ReadonlySet<string>,
  matches?: (node: LibraryNode) => boolean,
): PagedDetails {
  const out: PagedDetails = { heads: [], layers: new Map(), pages: new Map(), hidden: new Map() };
  const rowOf = new Map<string, LibraryDetailsRow>();
  if (groupOf.size > 0) for (const row of rows) rowOf.set(row.node.key, row);
  const done = new Set<PageGroup>();
  for (const row of rows) {
    const group = row.node.kind === "origin-figure" ? groupOf.get(row.node.entityId) : undefined;
    if (!group) {
      if (!matches || matches(row.node)) out.heads.push(row);
      continue;
    }
    if (done.has(group)) continue;
    done.add(group);
    const key = pageKey(group.lead.entityId);
    const node: FigureNode = { ...group.lead, key, name: pageName(group.lead) };
    let shown: readonly FigureNode[] = group.layers;
    let expanded = open.has(group.id);
    let hits: number | undefined;
    if (matches) {
      shown = group.layers.filter((layer) => matches(layer));
      if (shown.length === 0 && !matches(node)) continue;
      expanded = shown.length > 0;
      hits = shown.length;
    }
    const lead = rowOf.get(group.lead.key) ?? row;
    out.heads.push({ ...lead, node, type: "Origin page", dimensions: `${group.layers.length} layers` });
    out.pages.set(key, { layers: group.layers.length, expanded, leadKey: group.lead.key, matches: hits });
    if (expanded) {
      out.layers.set(key, shown.flatMap((layer) => {
        const layerRow = rowOf.get(layer.key);
        return layerRow ? [nested(layerRow, key)] : [];
      }));
    } else if (!matches) {
      for (const layer of group.layers) if (layer !== group.lead) out.hidden.set(layer.entityId, group.id);
    }
  }
  return out;
}

/** The final row order: each page row followed by its layer rows (the heads may have been sorted). */
export function flattenPagedDetails(heads: readonly LibraryDetailsRow[], layers: ReadonlyMap<string, LibraryDetailsRow[]>): LibraryDetailsRow[] {
  return layers.size === 0 ? [...heads] : heads.flatMap((row) => [row, ...(layers.get(row.node.key) ?? [])]);
}

/** A page row's key to layer 1's own key (what the reveal and the Tree/Details focus hand-over use). */
export const pageLeadKey = (key: string): string => key.replace(":page:", ":");

export interface PagedTiles {
  items: readonly LibraryNode[];
  /** A layer's key -> its page tile's key (layer 1's), for the layers a page tile stands for. */
  leadOf: ReadonlyMap<LibraryNodeKey, LibraryNodeKey>;
  /** A page tile's key -> its layer count. */
  layers: ReadonlyMap<LibraryNodeKey, number>;
}

/** One tile per page among the nodes of one container; every other node passes through unchanged. */
export function pageTileItems(siblings: readonly LibraryNode[]): PagedTiles {
  const leadOf = new Map<LibraryNodeKey, LibraryNodeKey>();
  const layers = new Map<LibraryNodeKey, number>();
  const groups = pageGroups(siblings);
  if (groups.length === 0) return { items: siblings, leadOf, layers };
  const groupOf = new Map<string, PageGroup>();
  for (const group of groups) for (const layer of group.layers) groupOf.set(layer.entityId, group);
  const items: LibraryNode[] = [];
  const done = new Set<PageGroup>();
  for (const node of siblings) {
    const group = node.kind === "origin-figure" ? groupOf.get(node.entityId) : undefined;
    if (!group) {
      items.push(node);
      continue;
    }
    if (done.has(group)) continue;
    done.add(group);
    items.push({ ...group.lead, name: pageName(group.lead) });
    layers.set(group.lead.key, group.layers.length);
    for (const layer of group.layers) leadOf.set(layer.key, group.lead.key);
  }
  return { items, leadOf, layers };
}
