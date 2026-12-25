// Pure projection/sort helpers for the Library Details renderer. The table
// consumes the SAME canonical LibraryHierarchy as Tree; sorting only a
// projected copy means a temporary Details sort can never rewrite the
// hierarchy's manual order.

import type { LibraryHierarchy, LibraryNode, LibraryNodeKind } from "./libraryHierarchy";

export type LibraryDetailsSortKey =
  | "manual"
  | "name"
  | "type"
  | "location"
  | "dimensions"
  // The two halves of the "dimensions" column, sorted as numbers.
  | "rows"
  | "cols"
  | "dataType"
  | "source"
  | "modified"
  | "tags"
  // PR L (L0.56) — project-metadata columns, selectable/off by default (see
  // lib/libraryDetailsColumns.ts). `sample` reads the imported header
  // (display-only); `notes`/`group` are the same batch-EDITABLE project
  // metadata store/datasetMeta.ts's single-row actions already write.
  | "sample"
  | "notes"
  | "group";
export type LibraryDetailsSortDirection = "asc" | "desc";

export interface LibraryDetailsRow {
  node: LibraryNode;
  manualIndex: number;
  type: string;
  location: string;
  dimensions: string;
  rows: string;
  cols: string;
  dataType: string;
  source: string;
  modified: string;
  tags: string;
  sample: string;
  notes: string;
  group: string;
}

const TYPE_LABELS: Record<LibraryNodeKind, string> = {
  folder: "Folder",
  workbook: "Workbook",
  worksheet: "Worksheet",
  "analysis-result": "Analysis result",
  "origin-figure": "Origin graph",
  "origin-group": "Unresolved Origin figures",
  "editable-figure": "Graph",
  "publication-figure": "Publication figure",
  page: "Figure page",
  report: "Report",
};

function flatten(nodes: readonly LibraryNode[], out: LibraryNode[]): void {
  for (const node of nodes) {
    out.push(node);
    flatten(node.children, out);
  }
}

function locationOf(node: LibraryNode, hierarchy: LibraryHierarchy): string {
  const names: string[] = [];
  const seen = new Set<string>();
  let parentKey = node.parentKey;
  while (parentKey && !seen.has(parentKey)) {
    seen.add(parentKey);
    const parent = hierarchy.byKey.get(parentKey);
    if (!parent) break;
    names.unshift(parent.name);
    parentKey = parent.parentKey;
  }
  return names.length > 0 ? names.join(" / ") : "Project";
}

function textMetadata(metadata: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "—";
}

/** Rows (0) or columns (1) of a worksheet; -1 for a node with no size. */
function sizeOf(node: LibraryNode, axis: 0 | 1): number {
  if (node.kind !== "worksheet") return -1;
  const { pending, data } = node.entity;
  return axis === 0 ? (pending?.rows ?? data.time.length) : (pending?.cols ?? data.labels.length);
}

const sizeText = (node: LibraryNode, axis: 0 | 1): string => {
  const n = sizeOf(node, axis);
  return n < 0 ? "—" : n.toLocaleString();
};

export function dimensionsOf(node: LibraryNode): string {
  return node.kind === "worksheet" ? `${sizeText(node, 0)} × ${sizeText(node, 1)}` : "—";
}

function dataTypeOf(node: LibraryNode): string {
  if (node.kind !== "worksheet") return "—";
  const metadata = node.entity.data.metadata ?? {};
  const named = textMetadata(metadata, ["technique", "data_type", "parser", "format"]);
  if (named !== "—") return named;
  const match = /\.([^.]+)$/.exec(node.name);
  return match ? match[1].toUpperCase() : "Data";
}

function sourceOf(node: LibraryNode): string {
  if (node.kind === "origin-group" && node.entity.variant === "link-tables") return "Links not resolved";
  if (node.kind === "origin-group" || (node.kind === "origin-figure" && node.entity.datasetId == null)) return "Unresolved";
  if (node.source.missingDatasetIds.length > 0) return "Missing data";
  if (node.kind === "worksheet") {
    if (node.entity.pending) return "On demand";
    return node.entity.source?.path ? "Linked file" : "Embedded";
  }
  if (node.kind === "workbook") return node.entity.source?.path ? "Linked file" : "Project";
  if (node.source.datasetIds.length > 0) return "Project data";
  return "Project";
}

function modifiedRaw(node: LibraryNode): string | undefined {
  let value: string | undefined;
  if (node.kind === "worksheet" || node.kind === "workbook") value = node.entity.importedAt;
  else if (node.kind === "page") value = node.entity.modifiedAt;
  else if (node.kind === "report") value = node.entity.report.created ?? undefined;
  else if (node.kind === "analysis-result") value = node.entity.updatedAt ?? node.entity.createdAt;
  return value;
}

const timeOf = (node: LibraryNode): number => Date.parse(modifiedRaw(node) ?? "") || 0;

function modifiedOf(node: LibraryNode): string {
  const value = modifiedRaw(node);
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString();
}

/** The imported header's sample identity (`data.metadata.sample`) —
 *  display-only: it is part of the raw imported header, never rewritten by a
 *  batch project-metadata edit (see store/datasetMeta.ts's frozen boundary). */
function sampleOf(node: LibraryNode): string {
  if (node.kind !== "worksheet") return "—";
  return textMetadata(node.entity.data.metadata ?? {}, ["sample"]);
}

export function libraryDetailsRows(hierarchy: LibraryHierarchy): LibraryDetailsRow[] {
  const nodes: LibraryNode[] = [];
  flatten(hierarchy.roots, nodes);
  return nodes.map((node, manualIndex) => ({
    node,
    manualIndex,
    type: node.kind === "origin-group" && node.entity.variant === "link-tables" ? "Origin link tables" : TYPE_LABELS[node.kind],
    location: locationOf(node, hierarchy),
    dimensions: dimensionsOf(node),
    rows: sizeText(node, 0),
    cols: sizeText(node, 1),
    dataType: dataTypeOf(node),
    source: sourceOf(node),
    modified: modifiedOf(node),
    tags: node.kind === "worksheet" ? (node.entity.tags ?? []).join(", ") || "—" : "—",
    sample: sampleOf(node),
    notes: node.kind === "worksheet" ? node.entity.notes?.trim() || "—" : "—",
    group: node.kind === "worksheet" ? node.entity.group?.trim() || "—" : "—",
  }));
}

function valueOf(row: LibraryDetailsRow, key: LibraryDetailsSortKey): string | number {
  if (key === "manual") return row.manualIndex;
  if (key === "name") return row.node.name;
  return row[key];
}

/** Flat roving-focus arithmetic for the Details table (plan follow-up 4a):
 *  Up/Down step through the CURRENT (sorted) row order, Home/End reach the
 *  boundaries, everything clamps — no wrap, matching the tree's roving
 *  focus. Deliberately NOT lib/libraryTreeNav.ts: that module's Left/Right
 *  disclosure semantics are hierarchy-only and must not reappear in a flat
 *  sort (the 4a booking is explicit about this). Null = not a navigation
 *  key, or nothing to move to — the caller leaves focus (and the keystroke's
 *  defaultPrevented state) alone so unrelated keys keep bubbling. */
export function detailsNavIndex(count: number, index: number, key: string): number | null {
  if (count === 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowUp") return Math.max(0, index - 1);
  if (key === "ArrowDown") return Math.min(count - 1, index < 0 ? 0 : index + 1);
  return null;
}

export function sortLibraryDetailsRows(
  rows: readonly LibraryDetailsRow[],
  key: LibraryDetailsSortKey,
  direction: LibraryDetailsSortDirection,
): LibraryDetailsRow[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    // The cells read "8,000" and "1/5/2027": text order is not size or date order.
    const axis = key === "cols" ? 1 : 0;
    const bySize = key === "rows" || key === "cols" || key === "dimensions";
    const av = bySize ? sizeOf(a.node, axis) : key === "modified" ? timeOf(a.node) : valueOf(a, key);
    const bv = bySize ? sizeOf(b.node, axis) : key === "modified" ? timeOf(b.node) : valueOf(b, key);
    const compared =
      typeof av === "number" && typeof bv === "number"
        ? av - bv
        : String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" });
    return sign * (compared || (key === "dimensions" ? sizeOf(a.node, 1) - sizeOf(b.node, 1) : 0)) || a.manualIndex - b.manualIndex;
  });
}
