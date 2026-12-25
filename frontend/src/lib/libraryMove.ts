// Where a Library Tree drag (or Alt+Up / Alt+Down) lands. PURE: one planner
// decides both what the insertion line says and what the drop writes, so the
// two cannot disagree (GUI_REDESIGN_PLAN 5.5).
//
// The order rules are lib/libraryHierarchy's:
//   - inside a folder or a workbook, siblings sort by their `order` key within
//     a band (folders above workbooks);
//   - at the top level, anything holding data sorts by the EARLIEST dataset
//     under it (position in `datasets`), so a top-level move reorders that
//     array. Items without data keep their own order keys.
// A sheet's folder follows its workbook, so sheets only reorder within it.

import { isSelfOrDescendant, moveFolder } from "./foldertree";
import {
  buildLibraryHierarchy,
  collapsedSheetOf,
  type LibraryHierarchy,
  type LibraryNode,
  type LibraryNodeKey,
} from "./libraryHierarchy";
import { plural } from "./plural";
import type { Dataset, FolderNode } from "./types";
import type { WorkbookNode } from "./workbooks";

export interface MoveState {
  folders: FolderNode[];
  workbooks: WorkbookNode[];
  datasets: Dataset[];
}

/** What is being dragged. `ids`: a multi-selection of datasets. */
export interface DragSubject {
  kind: "folder" | "workbook" | "dataset";
  id: string;
  ids?: readonly string[];
}

export type MoveTarget =
  | { key: LibraryNodeKey; zone: "above" | "below" | "into" }
  | { key: null }; // the end of the top level

/** `patch` null: nothing may happen here and `label` says why. */
export interface MovePlan {
  patch: Partial<MoveState> | null;
  label: string;
  /** The undo step's name. */
  undo?: string;
}

/** The name a node's row shows: a single-sheet workbook reads as its sheet. */
const shownName = (node: LibraryNode): string => collapsedSheetOf(node)?.name ?? node.name;

function undoName(moved: readonly LibraryNode[]): string {
  if (moved.every((n) => n.kind === "folder")) return "move folder";
  return moved.every((n) => n.kind === "workbook") ? "move workbook" : "move in Library";
}

export const hierarchyOf = (s: MoveState): LibraryHierarchy =>
  buildLibraryHierarchy({ folders: s.folders, workbooks: s.workbooks, datasets: s.datasets });

interface Units {
  nodes: LibraryNode[];
  /** Selected sheets whose workbook is not wholly selected: they cannot move. */
  stays: number;
  sheets: string[];
}

/** The hierarchy nodes a subject stands for, in display order. */
function unitsOf(s: MoveState, h: LibraryHierarchy, subject: DragSubject): Units {
  const keys = new Set<LibraryNodeKey>();
  const sheets: string[] = [];
  let stays = 0;
  if (subject.kind !== "dataset") keys.add(`${subject.kind}:${subject.id}`);
  else {
    const ids = new Set(subject.ids ?? [subject.id]);
    const unselected = new Set<string>(); // workbooks with a sheet that is not being dragged
    for (const d of s.datasets) if (d.workbookId && !ids.has(d.id)) unselected.add(d.workbookId);
    for (const id of ids) {
      const node = h.byKey.get(`worksheet:${id}`);
      if (!node) continue;
      sheets.push(id);
      const parent = node.parentKey ? h.byKey.get(node.parentKey) : undefined;
      if (parent?.kind !== "workbook") keys.add(node.key);
      else if (!unselected.has(parent.entityId)) keys.add(parent.key);
      else stays += 1;
    }
  }
  const nodes: LibraryNode[] = [];
  const walk = (list: readonly LibraryNode[]) => {
    for (const node of list) {
      if (keys.has(node.key)) nodes.push(node);
      else walk(node.children);
    }
  };
  walk(h.roots);
  return { nodes, stays, sheets };
}

function dataIds(node: LibraryNode, out: Set<string> = new Set()): Set<string> {
  if (node.kind === "worksheet") out.add(node.entityId);
  for (const child of node.children) dataIds(child, out);
  return out;
}

/** Folders and loose sheets sort together, above workbooks. */
const band = (node: LibraryNode): number => (node.kind === "workbook" ? 1 : 0);

const sameSequence = <T,>(a: readonly T[], b: readonly T[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** `list` with `moved` taken out and put back before/after `at`. */
function spliced(list: readonly LibraryNode[], moved: readonly LibraryNode[], at: LibraryNode | null, below: boolean): LibraryNode[] {
  const out = new Set(moved);
  const rest = list.filter((n) => !out.has(n));
  const i = at ? rest.indexOf(at) + (below ? 1 : 0) : rest.length;
  return [...rest.slice(0, i), ...moved, ...rest.slice(i)];
}

/** `items` with each listed id's `order` set to its position. */
function renumbered<T extends { id: string; order?: number }>(items: readonly T[], ids: readonly string[]): T[] {
  const at = new Map(ids.map((id, i) => [id, i]));
  return items.map((item) => (at.has(item.id) && item.order !== at.get(item.id) ? { ...item, order: at.get(item.id) } : item));
}

/** Set the folder of the moved folders and workbooks (with their sheets). */
function reparented(s: MoveState, moved: readonly LibraryNode[], folderId: string | null): MoveState {
  const folders = new Set(moved.filter((n) => n.kind === "folder").map((n) => n.entityId));
  const books = new Set(moved.filter((n) => n.kind === "workbook").map((n) => n.entityId));
  return {
    folders: s.folders.map((f) => (folders.has(f.id) && f.parentId !== folderId ? { ...f, parentId: folderId } : f)),
    workbooks: s.workbooks.map((w) => (books.has(w.id) && (w.folderId ?? null) !== folderId ? { ...w, folderId: folderId ?? undefined } : w)),
    datasets: s.datasets.map((d) => (d.workbookId && books.has(d.workbookId) && (d.folderId ?? null) !== folderId ? { ...d, folderId: folderId ?? undefined } : d)),
  };
}

/** Only the slices that changed, so an unchanged one keeps its identity. */
function patchOf(before: MoveState, after: MoveState): Partial<MoveState> {
  const patch: Partial<MoveState> = {};
  if (!after.folders.every((f, i) => f === before.folders[i])) patch.folders = after.folders;
  if (!after.workbooks.every((w, i) => w === before.workbooks[i])) patch.workbooks = after.workbooks;
  if (!after.datasets.every((d, i) => d === before.datasets[i])) patch.datasets = after.datasets;
  return patch;
}

function cannotEnter(s: MoveState, moved: readonly LibraryNode[], folderId: string | null): boolean {
  return moved.some((n) => n.kind === "folder" && isSelfOrDescendant(s.folders, n.entityId, folderId));
}

export function planMove(
  s: MoveState,
  h: LibraryHierarchy,
  subject: DragSubject,
  target: MoveTarget,
  /** The rows on screen. A reorder that changes nothing AMONG THEM is no move
   *  (hidden Origin books, a type filter, a focused folder). */
  shown?: ReadonlySet<LibraryNodeKey> | null,
): MovePlan | null {
  const { nodes: moved, stays, sheets } = unitsOf(s, h, subject);
  const t = target.key === null ? null : h.byKey.get(target.key);
  if (target.key !== null && !t) return null;
  const parent = t?.parentKey ? h.byKey.get(t.parentKey) : undefined;
  const movedSet = new Set(moved);
  const unchanged = (next: readonly LibraryNode[], now: readonly LibraryNode[]): boolean => {
    const seen = (n: LibraryNode) => !shown || shown.has(n.key) || movedSet.has(n);
    return sameSequence(next.filter(seen), now.filter(seen));
  };

  // Sheets reorder among their own workbook's sheets.
  if (target.key !== null && t!.kind === "worksheet" && parent?.kind === "workbook") {
    const siblings = parent.children.filter((n) => n.kind === "worksheet");
    const picked = new Set(sheets);
    const dragged = siblings.filter((n) => picked.has(n.entityId));
    if (dragged.length === 0 || dragged.length !== sheets.length || dragged.includes(t!) || target.zone === "into") return null;
    const next = spliced(siblings, dragged, t!, target.zone === "below");
    if (sameSequence(next, siblings)) return null;
    // Both orders: the keys the tree sorts by, and the array (sheet tabs, a book added to a graph).
    const keyed = renumbered(s.datasets, next.map((n) => n.entityId));
    const byId = new Map(keyed.map((d) => [d.id, d]));
    const ids = new Set(siblings.map((n) => n.entityId));
    let at = 0;
    const datasets = keyed.map((d) => (ids.has(d.id) ? byId.get(next[at++]!.entityId)! : d));
    return { patch: { datasets }, label: placeLabel(dragged, target.zone, t!.name), undo: "reorder datasets" };
  }

  const stay = stays > 0 ? `, ${stays} sheet${plural(stays)} stay${stays === 1 ? "s" : ""} with ${stays === 1 ? "its workbook" : "their workbooks"}` : "";
  if (moved.length === 0) return stays > 0 ? { patch: null, label: "Sheets stay with their workbook" } : null;
  const count = moved.length > 1 ? `${moved.length} items ` : "";

  if (target.key !== null && target.zone === "into") {
    if (t!.kind !== "folder") return null;
    const folderId = t!.entityId;
    if (cannotEnter(s, moved, folderId)) return null;
    if (moved.some((n) => n.kind === "worksheet")) return { patch: null, label: "A sheet outside a workbook stays at the top level" };
    const entering = moved.filter((n) => n.parentKey !== t!.key);
    if (entering.length === 0) return null;
    let folders = reparented(s, entering, folderId).folders;
    for (const n of entering) if (n.kind === "folder") folders = moveFolder(folders, n.entityId, folderId);
    const patch = patchOf(s, { ...reparented(s, entering, folderId), folders });
    if (Object.keys(patch).length === 0) return null;
    return { patch, label: `Move ${count}inside ${t!.name}${stay}`, undo: undoName(entering) };
  }

  // Before or after a row (or at the end of the top level).
  const below = target.key !== null && target.zone === "below";
  if (t && (movedSet.has(t) || (t.kind !== "folder" && t.kind !== "workbook" && t.kind !== "worksheet"))) return null;
  if (parent && parent.kind !== "folder") return null; // a group or a workbook holds no folders or workbooks
  if (moved.some((n) => n.parentKey && h.byKey.get(n.parentKey)?.kind === "origin-group")) return null;
  const folderId = parent?.entityId ?? null;
  if (cannotEnter(s, moved, folderId)) return null;
  if (folderId !== null && moved.some((n) => n.kind === "worksheet")) return null;

  const siblings = parent ? parent.children : h.roots;
  const sameParent = moved.every((n) => n.parentKey === (t ? t.parentKey : null));
  if (!t && sameParent) return null; // already at the top level
  const holdsData = (n: LibraryNode) => dataIds(n).size > 0;
  let after = reparented(s, moved, folderId);

  if (folderId === null && (t ? holdsData(t) : moved.every(holdsData))) {
    if (!moved.every(holdsData)) return { patch: null, label: "An empty folder or workbook has no place among the data" };
    const block = new Set<string>();
    for (const n of moved) dataIds(n, block);
    const next = t ? spliced(siblings, moved, t, below) : spliced(siblings, moved, null, false);
    if (sameParent && unchanged(next, siblings)) return null;
    // Before the first dataset of whatever now follows the block.
    const follower = next[next.indexOf(moved[moved.length - 1]!) + 1];
    const followerIds = follower ? dataIds(follower) : new Set<string>();
    const rest = after.datasets.filter((d) => !block.has(d.id));
    let at = followerIds.size ? rest.findIndex((d) => followerIds.has(d.id)) : rest.length;
    if (at < 0) at = rest.length;
    after = { ...after, datasets: [...rest.slice(0, at), ...after.datasets.filter((d) => block.has(d.id)), ...rest.slice(at)] };
  } else {
    const wanted = t ? band(t) : band(moved[0]!);
    if (moved.some((n) => band(n) !== wanted)) return null; // folders stay above workbooks
    if (folderId === null && moved.some(holdsData)) return null; // data ranks by its own place, not beside an empty item
    const peers = siblings.filter((n) => band(n) === wanted && n.kind !== "origin-group" && (folderId !== null || !holdsData(n)));
    const next = spliced(peers, moved, t ?? null, below);
    if (sameParent && unchanged(next, peers)) return null;
    const ids = (kind: LibraryNode["kind"]) => next.filter((n) => n.kind === kind).map((n) => n.entityId);
    after = {
      folders: renumbered(after.folders, ids("folder")),
      workbooks: renumbered(after.workbooks, ids("workbook")),
      datasets: after.datasets,
    };
  }

  const patch = patchOf(s, after);
  if (Object.keys(patch).length === 0) return null;
  const undo = undoName(moved);
  if (!t) return { patch, label: `Move ${count}to the top level${stay}`, undo };
  const out = sameParent ? "" : parent ? `Move ${count}into ${parent.name}: ` : `Move ${count}to the top level: `;
  const place = sameParent ? placeLabel(moved, below ? "below" : "above", shownName(t)) : `${below ? "after" : "before"} ${shownName(t)}`;
  return { patch, label: `${out}${place}${stay}`, undo };
}

function placeLabel(moved: readonly LibraryNode[], zone: "above" | "below" | "into", name: string): string {
  return `Place ${moved.length > 1 ? `${moved.length} items ` : ""}${zone === "below" ? "after" : "before"} ${name}`;
}
