// A worksheet's column widths (MAIN_PLAN #3, W10): the widths saved with the sheet (`Dataset.columnProps[col].width`) with the
// live drag draft laid over them. A header-edge drag only moves the draft; the release writes it to the sheet as
// one undo step, so a half-finished drag never reaches the store or the .dwk. Its own file because
// useWorksheetView.ts is over its size budget.

import { useEffect, useMemo, useRef, useState } from "react";

import { clampColWidth } from "../../../lib/gridwindow";
import type { Dataset } from "../../../lib/types";
import { setColumnWidths } from "../../../store/worksheetColumnView";

export interface ColumnWidths {
  /** Saved widths with the draft over them, by column (-1 is X). */
  colWidths: Record<number, number>;
  /** A drag step: clamped, kept as a draft. */
  setColWidth: (col: number, width: number) => void;
  /** The drag ended: save the draft. */
  commitColWidths: () => void;
}

export function useColumnWidths(ds: Dataset): ColumnWidths {
  const [draft, setDraft] = useState<Record<number, number>>({});
  const draftRef = useRef(draft); // the drag's pointerup reads it from a listener made at pointerdown
  const colWidths = useMemo(() => {
    const saved: Record<number, number> = {};
    for (const [k, p] of Object.entries(ds.columnProps ?? {})) if (p.width !== undefined) saved[Number(k)] = clampColWidth(p.width);
    return { ...saved, ...draft };
  }, [ds.columnProps, draft]);
  // A draft is a gesture on one sheet: a dataset switch drops it (saved widths belong to their sheet).
  useEffect(() => {
    draftRef.current = {};
    setDraft({});
  }, [ds.id]);
  const setColWidth = (col: number, width: number) => {
    const clamped = clampColWidth(width);
    // Bail on identity when a drag is pinned at the min/max clamp - otherwise every pointermove
    // forces a full grid re-render for zero visual change.
    if (draftRef.current[col] === clamped) return;
    draftRef.current = { ...draftRef.current, [col]: clamped };
    setDraft(draftRef.current);
  };
  const commitColWidths = () => {
    const pending = draftRef.current;
    draftRef.current = {};
    setDraft({});
    if (Object.keys(pending).length) setColumnWidths(ds.id, pending);
  };
  return { colWidths, setColWidth, commitColWidths };
}
