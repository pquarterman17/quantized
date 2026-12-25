// The Library Tree's row drag (GUI_REDESIGN_PLAN 5.5, decision 7): the whole
// row is the handle, and while a row is dragged over another an insertion line
// and a label say exactly what the drop will do (lib/libraryMove.ts decides both).
//
// A row's own controls (buttons, checkbox, caret, tag chips, the rename box,
// its menu) never start a drag: the press is remembered and a drag that began
// on one is cancelled, so the click still lands. While a text box is open the
// row is not draggable at all (a draggable ancestor breaks text selection).
//
// Payloads: FOLDER_DND / WORKBOOK_DND / DATASET_DND as before, so plot windows
// and graphs take a drag unchanged. A multi-selection puts a JSON array of
// dataset ids in WORKBOOK_DND, which the graph drop reads as "add these".

import { useRef, useState } from "react";
import { createPortal } from "react-dom";

import { DATASET_DND, FOLDER_DND, WORKBOOK_DND } from "./dnd";
import { idList } from "../../lib/dndIds";
import { watchStageDrop } from "./stageDrop";
import type { DragSubject, MovePlan } from "../../lib/libraryMove";
import { commitMove, liveDrag, planFor, selectedWith } from "../../store/libraryMoveApply";
import { useDragEndReset } from "../Stage/useDragEndReset";
import { dropZoneAt } from "../../lib/foldertree";
import type { LibraryNodeKey } from "../../lib/libraryHierarchy";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";

const CONTROLS = "button, input, textarea, select, a[href], label, [role='button'], [role='checkbox'], [role='menu'], .qzk-tag, .qzk-stale-dot";

const ownTypes = (types: readonly string[]): boolean =>
  types.includes(FOLDER_DND) || types.includes(WORKBOOK_DND) || types.includes(DATASET_DND);

function payloadSubject(dt: DataTransfer): DragSubject | null {
  const folder = dt.types.includes(FOLDER_DND) ? dt.getData(FOLDER_DND) : "";
  if (folder) return { kind: "folder", id: folder };
  const book = dt.types.includes(WORKBOOK_DND) ? dt.getData(WORKBOOK_DND) : "";
  const many = book ? idList(book) : null;
  if (many) return { kind: "dataset", id: many[0]!, ids: many };
  if (book) return { kind: "workbook", id: book };
  const dataset = dt.types.includes(DATASET_DND) ? dt.getData(DATASET_DND) : "";
  return dataset ? { kind: "dataset", id: dataset } : null;
}

interface SourceProps {
  draggable: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}

/** A small badge under the pointer naming how many rows are moving. */
function countBadge(doc: Document, dt: DataTransfer, n: number): void {
  if (!dt.setDragImage) return;
  const badge = doc.createElement("div");
  badge.className = "qzk-drop-label";
  badge.style.top = "-100px";
  badge.textContent = `${n} items`;
  doc.body.appendChild(badge);
  dt.setDragImage(badge, -12, -8);
  setTimeout(() => badge.remove(), 0);
}

/** Make a whole row the drag source. `datasetId`: a single-sheet workbook's
 *  row also carries its sheet, so graphs light up for it. */
export function useRowDragSource(
  subject: { kind: DragSubject["kind"]; id: string; datasetId?: string },
  editing: boolean,
): SourceProps {
  const setActiveDrag = useLibraryStore((s) => s.setActiveDrag);
  const pressed = useRef<Element | null>(null);
  return {
    draggable: !editing,
    onPointerDown: (e) => {
      pressed.current = e.target as Element;
    },
    onDragStart: (e) => {
      const row = e.currentTarget;
      const control = pressed.current?.closest(CONTROLS);
      if (editing || (control && control !== row && row.contains(control))) return void e.preventDefault();
      e.stopPropagation();
      const sheet = subject.kind === "dataset" ? subject.id : subject.datasetId;
      const ids = sheet ? selectedWith(sheet) : null;
      const dt = e.dataTransfer;
      if (subject.kind === "folder") dt.setData(FOLDER_DND, subject.id);
      if (sheet) dt.setData(DATASET_DND, sheet);
      if (ids) dt.setData(WORKBOOK_DND, JSON.stringify(ids));
      else if (subject.kind === "workbook") dt.setData(WORKBOOK_DND, subject.id);
      dt.effectAllowed = "move";
      watchStageDrop();
      if (ids) countBadge(row.ownerDocument, dt, ids.length);
      setActiveDrag({ kind: subject.kind, id: subject.id, ...(subject.datasetId ? { datasetId: subject.datasetId } : {}), ...(ids ? { ids } : {}) });
    },
    onDragEnd: () => setActiveDrag(null),
  };
}

interface Cue {
  zone: "above" | "below" | "into" | null;
  text: string;
  x: number;
  y: number;
  line: { left: number; top: number; width: number } | null;
}

/** The line's place: the row's top edge, or -- "after" an open folder or
 *  workbook -- the bottom of the last row inside it, at the row's indent. */
function lineFor(row: HTMLElement, below: boolean): Cue["line"] {
  const level = Number(row.getAttribute("aria-level") ?? 1);
  const rect = row.getBoundingClientRect();
  let bottom = rect.bottom;
  if (below && row.getAttribute("aria-expanded") === "true") {
    for (let next = row.nextElementSibling; next && Number(next.getAttribute("aria-level")) > level; next = next.nextElementSibling) {
      bottom = next.getBoundingClientRect().bottom;
    }
  }
  const tree = row.parentElement?.getBoundingClientRect() ?? rect;
  const left = tree.left + (level - 1) * 14;
  return { left, top: (below ? bottom : rect.top) - 1, width: Math.max(0, tree.right - left) };
}

/** Make a row a drop target; a null `key` is the end of the top level.
 *  `onInto`: a drop inside a folder (it opens). */
export function useRowDrop(key: LibraryNodeKey | null, enabled: boolean, onInto?: () => void, intoOnly = false) {
  const [cue, setCue] = useState<Cue | null>(null);
  useDragEndReset(cue !== null, () => setCue(null));
  const folder = key?.startsWith("folder:") ?? false;

  /** The zone under the pointer and what a drop there would do. */
  const resolve = (e: React.DragEvent, subject: DragSubject): { zone: Cue["zone"]; plan: MovePlan | null } => {
    if (key === null) return { zone: "into", plan: planFor(subject, { key }) };
    // A sorted or filtered list has no "above": only a move into a folder.
    if (intoOnly) return { zone: "into", plan: folder ? planFor(subject, { key, zone: "into" }) : null };
    const rect = e.currentTarget.getBoundingClientRect();
    const edge = folder ? dropZoneAt(rect, e.clientY) : e.clientY < rect.top + rect.height / 2 ? "above" : "below";
    const plan = planFor(subject, { key, zone: edge });
    // A folder's edge that means nothing for this drag is still the folder.
    if (folder && edge !== "into" && !plan?.patch) return { zone: "into", plan: planFor(subject, { key, zone: "into" }) };
    return { zone: edge, plan };
  };

  if (!enabled) return { dropClass: "", cue: null, dropProps: {} };
  return {
    dropClass: cue?.zone === "into" ? " dropinto" : cue?.zone ? ` drop-${cue.zone}` : "",
    cue:
      cue &&
      createPortal(
        <>
          {cue.line && <div className="qzk-insert-line" aria-hidden="true" style={cue.line} />}
          <div className="qzk-drop-label" style={{ left: cue.x + 14, top: cue.y + 14 }}>
            {cue.text}
          </div>
        </>,
        document.body, // own-document: main-only (the Library is the main window's fixed column)
      ),
    dropProps: {
      onDragOver: (e: React.DragEvent) => {
        if (!ownTypes(e.dataTransfer.types)) return;
        e.stopPropagation(); // this row decides, not the tree around it
        const drag = liveDrag();
        const found = drag ? resolve(e, drag) : null;
        if (!found?.plan) return setCue(null);
        const { zone, plan } = found;
        const allowed = plan.patch !== null;
        if (allowed) e.preventDefault();
        setCue({
          zone: allowed ? zone : null,
          text: plan.label,
          x: e.clientX,
          y: e.clientY,
          line: allowed && zone !== "into" ? lineFor(e.currentTarget as HTMLElement, zone === "below") : null,
        });
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setCue(null);
      },
      onDrop: (e: React.DragEvent) => {
        setCue(null);
        if (!ownTypes(e.dataTransfer.types)) return;
        e.stopPropagation();
        const subject = payloadSubject(e.dataTransfer);
        if (!subject) return;
        e.preventDefault();
        const { zone, plan } = resolve(e, subject);
        commitMove(plan);
        if (zone === "into" && plan?.patch !== null) onInto?.();
      },
    },
  };
}

/** The strip under the rows that takes a nested row out to the top level. It
 *  stays mounted (a drag's own cleanup runs before the drop is delivered) and
 *  takes room only while such a drag is in flight. */
export function RootDrop() {
  useLibraryStore((s) => s.activeDrag); // re-render as a drag starts and ends
  const drop = useRowDrop(null, true);
  const drag = liveDrag();
  const useful = drag !== null && !!planFor(drag, { key: null })?.patch;
  return (
    <div className={`qzk-lib-root-drop${useful ? " active" : ""}${drop.dropClass}`} {...drop.dropProps}>
      {useful ? "Move to the top level" : ""}
      {drop.cue}
    </div>
  );
}
