// Alt+Up / Alt+Down on a Library row: one step among its neighbours, through
// the same planner a drag uses (lib/libraryMove.ts), so the keyboard can do what the
// pointer can.

import type { DragSubject } from "../../lib/libraryMove";
import type { FlatLibraryNode, LibraryNodeKey } from "../../lib/libraryHierarchy";
import { commitMove, isShown, moveContext, planFor, selectedWith } from "../../store/libraryMoveApply";

export interface KeyMove {
  moved: boolean;
  /** What happened, for the live region. */
  text: string;
}

/** Move `row` up (-1) or down (1). Null: this kind of row has no order. */
export function moveRowByKey(row: FlatLibraryNode, dir: -1 | 1): KeyMove | null {
  const { node, workbook } = row;
  if (node.kind !== "folder" && node.kind !== "workbook" && node.kind !== "worksheet") return null;
  const together = node.kind === "worksheet" ? selectedWith(node.entityId) : null;
  const subject: DragSubject =
    together
      ? { kind: "dataset", id: node.entityId, ids: together }
      : workbook
        ? { kind: "workbook", id: workbook.entityId }
        : { kind: node.kind === "worksheet" ? "dataset" : node.kind, id: node.entityId };
  const key: LibraryNodeKey = workbook?.key ?? node.key;
  const { h } = moveContext();
  const self = h.byKey.get(key);
  if (!self) return null;
  const siblings = (self.parentKey ? h.byKey.get(self.parentKey)?.children : h.roots) ?? [];
  for (let i = siblings.indexOf(self) + dir; i >= 0 && i < siblings.length; i += dir) {
    if (!isShown(siblings[i]!.key)) continue; // never past a row nobody can see
    const plan = planFor(subject, { key: siblings[i]!.key, zone: dir < 0 ? "above" : "below" });
    if (commitMove(plan)) return { moved: true, text: plan!.label.replace(/^(Place|Move)\b/, "Moved") };
  }
  return { moved: false, text: `${self.name} cannot move ${dir < 0 ? "up" : "down"}` };
}
