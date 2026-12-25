// The store side of a Library move (lib/libraryMove.ts plans it): the library
// as it stands, and the write -- ONE undo step.

import { hierarchyOf, planMove, type DragSubject, type MovePlan, type MoveState, type MoveTarget } from "../lib/libraryMove";
import type { LibraryHierarchy } from "../lib/libraryHierarchy";
import { useApp } from "./useApp";

// One hierarchy per library state: a drag asks for it on every row it crosses.
let cache: { s: MoveState; h: LibraryHierarchy } | null = null;

export function moveContext(): { s: MoveState; h: LibraryHierarchy } {
  const { folders, workbooks, datasets } = useApp.getState();
  if (cache?.s.folders !== folders || cache.s.workbooks !== workbooks || cache.s.datasets !== datasets) {
    const s = { folders, workbooks, datasets };
    cache = { s, h: hierarchyOf(s) };
  }
  return cache;
}

export const planFor = (subject: DragSubject, target: MoveTarget): MovePlan | null => {
  const { s, h } = moveContext();
  return planMove(s, h, subject, target);
};

export function commitMove(plan: MovePlan | null): boolean {
  if (!plan?.patch) return false;
  useApp.getState().recordHistory(plan.undo ?? "move in Library");
  useApp.setState(plan.patch);
  return true;
}

/** The whole multi-selection, when dataset `id` is part of one. */
export function selectedWith(id: string): string[] | null {
  const { selectedIds } = useApp.getState();
  return selectedIds.length > 1 && selectedIds.includes(id) ? [...selectedIds] : null;
}

/** The Library drag in flight, as the planner takes it. */
export function liveDrag(): DragSubject | null {
  const drag = useApp.getState().activeDrag;
  if (!drag || drag.kind === "column") return null;
  if (drag.ids) return { kind: "dataset", id: drag.ids[0]!, ids: drag.ids };
  return { kind: drag.kind, id: drag.id };
}
