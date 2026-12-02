// One Library Tree row per Origin PAGE (graph window), not per layer. An Origin graph window with N layers
// is N `origin-figure` entries that share a window name; before this module the Tree listed all N, and a
// 12-layer page took 12 rows that all opened the same page, each named after its layer's first note.
//
// WHICH LAYERS BELONG TO A PAGE is not decided here. `figureLayerFamily` (lib/originFigures.ts) is the
// rule the apply path uses to open a page: `applyOriginFigure` takes the clicked layer's family, so
// opening ANY layer opens the whole window (a Y/Y2 pair becomes one plot, 3+ layers become panels). This
// module runs that same function over the entries that sit side by side in the Library (same parent),
// so a page row stands for exactly the layers one open shows together. Two details of that rule matter:
//  - Layers the Library files under DIFFERENT parents (one bound to a workbook, one in the "Unresolved
//    Origin figures" group) stay separate rows: they are not placed together, so one row would hide
//    where one of them lives.
//  - Whether every layer of a family RESOLVES a dataset is only known at apply time, and the apply path
//    falls back to "showing this layer only" with a toast when one does not. The Library cannot know it
//    without the lazy apply modules, so the page row opens the page through layer 1, as a double-click
//    on layer 1 did before, and that fallback behaves as it always did.
//
// DERIVED, NEVER STORED. The hierarchy (`libraryHierarchy.ts`), Details, search, reveal and the Tiles
// workspace still hold every layer as its own node; only the Tree's flattened rows are regrouped, in
// the Tree's own lazy chunk, so nothing here is eager. A page row is a copy of layer 1's node under a
// key of its own: selection, Enter, the context menu and Delete act on layer 1 exactly as before, and
// layer 1 still has its own row among the layer rows when the page is expanded. Expansion reuses the
// session-only `expandedOriginGroupIds` list the "Unresolved" groups use (id `page-<layer 1 id>`), so
// no `.dwk` field is involved.

import type { FlatLibraryNode, LibraryNode, LibraryNodeKey } from "./libraryHierarchy";
import { figureLayerFamily } from "./originFigures";

type FigureNode = Extract<LibraryNode, { kind: "origin-figure" }>;

/** The layers of one page among a parent's children. */
export interface PageGroup {
  /** Disclosure id: the `expandedOriginGroupIds` entry that opens it. */
  id: string;
  /** Layer 1 (`figureLayerFamily` sorts layers ascending): the entry a double-click opens. */
  lead: FigureNode;
  /** Every layer, in the order the Tree lists them (the figures' import order). */
  layers: FigureNode[];
}

export const pageGroupId = (leadEntityId: string): string => `page-${leadEntityId}`;
export const pageKey = (leadEntityId: string): LibraryNodeKey => `origin-figure:page:${leadEntityId}`;

/** The multi-layer pages among `siblings` (nodes with one parent); a single layer is no page. */
export function pageGroups(siblings: readonly LibraryNode[]): PageGroup[] {
  const figures = siblings.filter((n): n is FigureNode => n.kind === "origin-figure");
  const entries = figures.map((n) => n.entity);
  const seen = new Set<string>();
  const groups: PageGroup[] = [];
  for (const figure of figures) {
    if (seen.has(figure.entityId)) continue;
    seen.add(figure.entityId);
    const family = figureLayerFamily(figure.entity, entries);
    if (family.length < 2) continue;
    const ids = new Set(family.map((member) => member.id));
    const layers = figures.filter((n) => ids.has(n.entityId));
    for (const layer of layers) seen.add(layer.entityId);
    const lead = layers.find((n) => n.entityId === family[0].id) ?? layers[0];
    groups.push({ id: pageGroupId(lead.entityId), lead, layers });
  }
  return groups;
}

/** How many Library rows a set of sibling nodes holds once pages are grouped: a page counts once. Only the
 *  origin-figure nodes are counted, so "figures: N" counts pages, the rows its click shows. */
export function figureRowCount(siblings: readonly LibraryNode[]): number {
  const figures = siblings.filter((n) => n.kind === "origin-figure").length;
  return pageGroups(siblings).reduce((n, g) => n - (g.layers.length - 1), figures);
}

/** A page's name: the Origin window name (what the user called the graph), not a layer's first note. */
export function pageName(lead: FigureNode): string {
  return (lead.entity.figure.name ?? "").trim() || lead.name;
}

export interface PageRows {
  rows: FlatLibraryNode[];
  /** Layer entry id -> page id, for layers (other than layer 1, which the page row stands for) a COLLAPSED page hides. */
  hidden: ReadonlyMap<string, string>;
}

/** Regroup the Tree's visible rows. `open` is the set of expanded page ids. Collapsed, a page is one row
 *  where its first layer was; expanded, the layer rows follow it one level deeper, unchanged. Every other
 *  row passes through as the same object, and with no multi-layer page `rows` itself comes back. */
export function groupPageRows(rows: readonly FlatLibraryNode[], open: ReadonlySet<string>): PageRows {
  const byParent = new Map<LibraryNodeKey | null, LibraryNode[]>();
  for (const { node } of rows) {
    if (node.kind === "origin-figure") byParent.set(node.parentKey, [...(byParent.get(node.parentKey) ?? []), node]);
  }
  const groupOf = new Map<string, PageGroup>();
  for (const siblings of byParent.values()) {
    for (const group of pageGroups(siblings)) for (const layer of group.layers) groupOf.set(layer.entityId, group);
  }
  const hidden = new Map<string, string>();
  if (groupOf.size === 0) return { rows: rows as FlatLibraryNode[], hidden };
  const out: FlatLibraryNode[] = [];
  const done = new Set<PageGroup>();
  for (const row of rows) {
    const group = row.node.kind === "origin-figure" ? groupOf.get(row.node.entityId) : undefined;
    if (!group) {
      out.push(row);
      continue;
    }
    if (done.has(group)) continue; // already placed with its page row
    done.add(group);
    const expanded = open.has(group.id);
    const key = pageKey(group.lead.entityId);
    out.push({
      node: { ...group.lead, key, name: pageName(group.lead) },
      hasChildren: true,
      expanded,
      pageLayers: group.layers.length,
    });
    for (const layer of group.layers) {
      if (expanded) out.push({ node: { ...layer, parentKey: key, depth: layer.depth + 1 }, hasChildren: false, expanded: false });
      else if (layer !== group.lead) hidden.set(layer.entityId, group.id); // the page row itself stands for layer 1
    }
  }
  return { rows: out, hidden };
}
