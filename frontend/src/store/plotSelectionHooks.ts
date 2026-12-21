// Plot-object selection hooks and helpers only the lazy inspector and stage layers call. Split out of `plotSelection.ts` to keep them out of the entry chunk.

import { useEffect, useRef } from "react";

import { usePlotSelection, type PlotSelection } from "./plotSelection";
import { useApp } from "./useApp";

/** Drop a selection that no longer names what it did (S6 / S7):
 *  - the active dataset or its columns changed — a channel is a column INDEX,
 *    so after a column insert / delete / re-import the same index would name
 *    a different curve;
 *  - a selected Y2 axis whose last Y2 curve went away.
 *  Mounted by the Inspector and the on-plot selection layer (idempotent). */
export function useSelectionGuards(): void {
  const columns = useApp((s) => {
    const d = s.datasets.find((x) => x.id === s.activeId);
    return `${s.activeId ?? ""}\u0001${d ? d.data.labels.join("\u0000") : ""}`;
  });
  const hasY2 = useApp((s) => (s.y2Keys?.length ?? 0) > 0);
  const seen = useRef(columns);
  useEffect(() => {
    if (seen.current === columns) return;
    seen.current = columns;
    usePlotSelection.setState({ sel: null });
  }, [columns]);
  useEffect(() => {
    const sel = usePlotSelection.getState().sel;
    if (!hasY2 && sel?.kind === "axis" && sel.axis === "y2") usePlotSelection.setState({ sel: null });
  }, [hasY2]);
}

/** The inverse of `selectionKey` ("" or an unknown key → null). */
export function parseSelectionKey(key: string): PlotSelection | null {
  if (key === "legend") return { kind: "legend" };
  const [kind, rest] = key.split(":");
  if (kind === "axis" && (rest === "x" || rest === "y" || rest === "y2")) return { kind: "axis", axis: rest };
  if (kind === "series" && rest !== undefined && /^\d+$/.test(rest)) return { kind: "series", channel: Number(rest) };
  return null;
}

/** Clear the plot selection once an annotation or shape becomes selected (the
 *  other half of the one-selection rule; the Inspector mounts this). */
export function useExclusiveSelection(): void {
  const objectSelected = useApp((s) => Boolean(s.selectedAnnotationId || s.selectedShapeId));
  useEffect(() => {
    if (objectSelected && usePlotSelection.getState().sel) usePlotSelection.setState({ sel: null });
  }, [objectSelected]);
}

/** Select a plot object (null clears). A non-null pick also drops any
 *  annotation / shape selection, so exactly one object is ever selected. */
export function selectPlotObject(sel: PlotSelection | null): void {
  usePlotSelection.setState({ sel });
  if (!sel) return;
  const s = useApp.getState();
  if (s.selectedAnnotationId) s.setSelectedAnnotationId(null);
  if (s.selectedShapeId) s.setSelectedShapeId(null);
}

/** Clear every selection: plot object, annotation and shape. */
export function clearAllSelection(): void {
  usePlotSelection.setState({ sel: null });
  const s = useApp.getState();
  if (s.selectedAnnotationId) s.setSelectedAnnotationId(null);
  if (s.selectedShapeId) s.setSelectedShapeId(null);
}
