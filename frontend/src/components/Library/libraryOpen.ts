// The single "open a Library node" dispatcher (LIBRARY_WORKBOOK_UX_PLAN PR
// C). Every open path in the tree — a workbook's remembered-child open
// (L0.6), a light artifact row's click, and the tree container's Enter key —
// funnels through `openLibraryNode` so there is exactly one definition of
// what "open" means per kind, and exactly one place that records L0.6's
// workbookLastChild. DatasetRow/FigureRow are REUSED components that predate
// this hierarchy and don't carry a LibraryNode, so they call
// `recordWorkbookOpen` directly alongside their own existing open action
// instead of routing through here — see their own onClick/onRowClick.
//
// `selectLibraryNode` lives in lib/librarySelect.ts (bundle diet slice 22,
// plans/BUNDLE_HEADROOM.md): the eager Library panel needs only that one, and
// every caller of this module is already lazy, so this module loads with them.

import type { FlatLibraryNode, LibraryNode } from "../../lib/libraryHierarchy";
import { figureLayerFamily } from "../../lib/originFigures";
import { openPageWithSign } from "../../lib/pageOpenSign";
import { useApp } from "../../store/useApp";
import { arrangementsNow } from "../../store/windowArrangementsLazy";
import { focusedWindowGuardsAgainst } from "../../store/windowOpenGuard";

/** Figures audit B1: how a Library OPEN applies an Origin graph. Applying
 *  replaces the target window's whole view, so when the focused window
 *  carries user edits for other data the graph opens in a new window instead
 *  (Origin: graph windows are independent). Onto the window already showing
 *  the graph's data — its book, a sibling book, or its overlay — it still
 *  refreshes in place. The row's ⊞ button always asks for a new window. */
export function originFigureOpenOpts(entryId: string): { newWindow: true } | undefined {
  const s = useApp.getState();
  const entry = s.originFigures.find((figure) => figure.id === entryId);
  if (!entry) return undefined;
  const family = new Set(figureLayerFamily(entry, s.originFigures).map((member) => member.id));
  const overlays = s.datasets.filter((d) => family.has(String((d.data.metadata ?? {}).origin_overlay_source ?? "")));
  const ids = [entry.datasetId ?? "", ...entry.siblingIds, ...overlays.map((d) => d.id)];
  return focusedWindowGuardsAgainst(s, ids) ? { newWindow: true } : undefined;
}

/** A Library OPEN of an Origin graph. A graph window already open on its own spatial page is brought forward (a minimized
 *  one restored) instead of opening a second copy; otherwise the apply and its new-window rule above. A page is found by
 *  the graph window it was applied from, so a window rebound to other data no longer counts. */
export function openOriginFigure(entryId: string, opts?: { newWindow?: boolean }): void {
  const s = useApp.getState();
  // `arrangementsNow` is null until a page has ever been made: then no window shows one. The apply and the first draw
  // can take seconds on a large page, so they run behind the Stage's sign (lib/pageOpenSign.ts).
  if (!opts && arrangementsNow()?.focusOpenPage(s, entryId)) return;
  // `keepOwn`: over another page the apply looks for what only the user can have made and leaves it alone (after a reopen nothing
  // else says that the page was edited); the look is in the lazy apply (store/originPageHere.ts)
  const how = opts ?? originFigureOpenOpts(entryId) ?? { keepOwn: true };
  void openPageWithSign(() => s.applyOriginFigure(entryId, how));
}

/** Record L0.6's remembered child for `workbookId` — a no-op when the node
 *  isn't nested under a workbook (undefined). Shared by every open path so a
 *  child opened from anywhere in the Library (tree, search, elsewhere)
 *  updates the same remembered-child map. */
export function recordWorkbookOpen(workbookId: string | undefined, key: string): void {
  if (!workbookId) return;
  useApp.getState().setWorkbookLastChild(workbookId, key);
}

/** The L0.25 selection test for one node, mirroring `selectLibraryNode`'s
 *  own worksheet/other split: a worksheet is selected through the app-wide
 *  `selectedIds`, every other kind through `librarySelection`. Shared by
 *  LibraryDetails and LibraryTree (E-c3's virtualization "keep the selected
 *  row visible" effect) so neither reimplements the split, and so importing
 *  one lazy-loaded renderer never pulls in the other's chunk.
 *
 *  Takes a `ReadonlySet` (E-c3 "keep selection operations indexed" —
 *  LIBRARY_WORKBOOK_UX_PLAN): both call sites run this once PER RENDERED
 *  ROW, so an `Array.includes` here would rescan the whole live selection
 *  once per row: O(rows × selection size) per render. Callers build the Set
 *  once per render (`useMemo`); membership is then O(1) per row. */
export function isSelected(
  node: LibraryNode,
  selectedIds: ReadonlySet<string>,
  selection: { kind: string; id: string } | null,
): boolean {
  return node.kind === "worksheet"
    ? selectedIds.has(node.entityId)
    : selection?.kind === node.kind && selection.id === node.entityId;
}

/** isSelected for a flattened ROW: a collapsed single-sheet workbook row
 *  (FlatLibraryNode.workbook) is highlighted by its sheet's dataset selection
 *  OR by a selection of the workbook it stands for. */
export function isRowSelected(
  row: FlatLibraryNode,
  selectedIds: ReadonlySet<string>,
  selection: { kind: string; id: string } | null,
): boolean {
  // An expanded page row (lib/libraryPages.ts) is not selected: its own layer-1 row below it is.
  return (isSelected(row.node, selectedIds, selection) && !(row.pageLayers && row.expanded))
    || (row.workbook != null && selection?.kind === "workbook" && selection.id === row.workbook.entityId);
}

/** The workbook id a node is nested under, or undefined when it isn't a
 *  workbook child (a folder/root-level item, or a cross-workbook artifact
 *  placed at a shared folder per L0.44). */
function owningWorkbookId(node: LibraryNode): string | undefined {
  return node.parentKey?.startsWith("workbook:") ? node.parentKey.slice("workbook:".length) : undefined;
}

/** L0.6: open a workbook's remembered child, or its first worksheet (source
 *  order — the hierarchy already sorts children) for a workbook with no
 *  remembered child yet. A childless workbook has nothing to open. */
function openWorkbookRemembered(node: Extract<LibraryNode, { kind: "workbook" }>): void {
  const lastKey = useApp.getState().workbookLastChild[node.entityId];
  const target = node.children.find((c) => c.key === lastKey) ?? node.children.find((c) => c.kind === "worksheet");
  if (target) openLibraryNode(target);
}

/** True when opening this node lands in the STAGE (a plot window): worksheet
 *  activation, an Origin figure applied to the active plot, an editable
 *  figure's plot window (all rendered by WindowCanvas inside Stage) — and a
 *  workbook, which resolves to its L0.6 remembered child (else its first
 *  worksheet). Pages, reports, and publication figures open workshop overlays
 *  that render ABOVE everything; folders only toggle disclosure.
 *
 *  OWNER DECISION (Paige, 2026-08-16, PR #145 review follow-up): opening a
 *  stage-target node from the wide Tile workspace must also RETURN to the
 *  plot — with the Stage replaced by tiles, the open would otherwise change
 *  the plot invisibly behind the workspace. This is the "changed-plot"
 *  counterpart of L0.25's "Escape returns to the UNCHANGED active plot". */
export function opensInStage(node: LibraryNode): boolean {
  if (node.kind === "worksheet" || node.kind === "origin-figure" || node.kind === "editable-figure") {
    return true;
  }
  if (node.kind !== "workbook") return false;
  const lastKey = useApp.getState().workbookLastChild[node.entityId];
  const target = node.children.find((c) => c.key === lastKey) ?? node.children.find((c) => c.kind === "worksheet");
  return target ? opensInStage(target) : false;
}

/** Open one Library node per its kind. Folders toggle expansion (they have no
 *  separate "open"); every other kind performs its canonical open action and
 *  records L0.6 for its owning workbook, if any. */
export function openLibraryNode(node: LibraryNode): void {
  const s = useApp.getState();
  if (node.kind === "folder") {
    s.toggleFolderExpanded(node.entityId);
    return;
  }
  if (node.kind === "workbook") {
    openWorkbookRemembered(node);
    return;
  }
  if (node.kind === "origin-group") {
    s.toggleOriginGroupExpanded(node.entityId); // a disclosure, like a folder
    return;
  }
  switch (node.kind) {
    case "worksheet":
      s.openFromLibrary(node.entityId); // re-audit #11: an Origin sheet's open plots it too
      break;
    case "origin-figure":
      openOriginFigure(node.entityId);
      break;
    case "editable-figure":
      s.openEditableFigure(node.entityId);
      break;
    case "publication-figure":
      s.openFigureDoc(node.entityId);
      break;
    case "page":
      s.openPageDocument(node.entityId);
      break;
    case "report":
      s.setOpenReport(node.entityId);
      break;
    case "analysis-result":
      useApp.setState({ openAnalysisResultId: node.entityId });
      break;
  }
  recordWorkbookOpen(owningWorkbookId(node), `${node.kind}:${node.entityId}`); // not node.key: a page row's key is its own
}
