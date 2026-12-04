// Apply a popup's patch to one plot object as ONE undo step (plan item 56): the note and shape popups call these inside their
// apply session, so the components read no store state themselves. The patch is made from the object as it is NOW (the popup
// may have been open while it moved), and an empty patch writes nothing, not even a history entry.
import type { Annotation, RefLine, RegionShade, Shape } from "../lib/types";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";

export function formatAnnotation(id: string, makePatch: (current: Annotation) => Parameters<ReturnType<typeof useApp.getState>["updateAnnotation"]>[1]): void {
  const current = useApp.getState().annotations.find((a) => a.id === id);
  if (!current) return;
  const patch = makePatch(current);
  if (Object.keys(patch).length === 0) return;
  asOneEditStep(useApp.getState, "format note", () => useApp.getState().updateAnnotation(id, patch));
}

export function formatShape(id: string, makePatch: (current: Shape) => Partial<Omit<Shape, "id">>): void {
  const current = useApp.getState().shapes.find((s) => s.id === id);
  if (!current) return;
  const patch = makePatch(current);
  if (Object.keys(patch).length === 0) return;
  asOneEditStep(useApp.getState, "format shape", () => useApp.getState().updateShape(id, patch));
}

/** A reference line's look (its colour, width, dash, opacity, label) as one undo step. */
export function formatRefLine(id: string, makePatch: (current: RefLine) => Partial<Omit<RefLine, "id">>): void {
  const st = useApp.getState();
  const current = st.refLines.find((r) => r.id === id);
  if (!current) return;
  const patch = makePatch(current);
  if (Object.keys(patch).length === 0) return;
  st.recordHistory("format reference line");
  useApp.setState((s) => ({ refLines: s.refLines.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}

/** A shaded region's colour and opacity as one undo step. */
export function formatRegionShade(id: string, makePatch: (current: RegionShade) => Partial<Omit<RegionShade, "id">>): void {
  const current = useApp.getState().regionShades.find((r) => r.id === id);
  if (!current) return;
  const patch = makePatch(current);
  if (Object.keys(patch).length === 0) return;
  useApp.getState().updateRegionShade(id, patch);
}
