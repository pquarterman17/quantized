// Which Curve Fit has a results table on its graph (session-only, like
// `fitAnnotationLinks`). The fit label then prints only the equation and R²:
// the parameters are already in the table (owner decision, round 2). The table
// is a graph layer; this map remembers which layer "Add results table to graph"
// wrote for a fit source, and `useFitTableShown` asks whether it is still there.
// Imported only by lazy code (graphLayerEdit is).

import { useSyncExternalStore } from "react";

import { layersOf } from "./graphLayerEdit";
import { useApp } from "./useApp";

const tables = new Map<string, { windowId: string; layerId: string }>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()); };

/** Record the table layer written for `key` (a fit source such as "single:<dataset>"). */
export function rememberFitTable(key: string, windowId: string, layerId: string): void {
  tables.set(key, { windowId, layerId });
  emit();
}

/** Whether the table written for `key` is still on its graph. */
export function fitTableShown(key: string | undefined): boolean {
  const t = key ? tables.get(key) : undefined;
  return !!t && layersOf(t.windowId).some((l) => l.id === t.layerId && l.kind === "table");
}

/** The tables on the focused graph as axes fractions [left, top, width, height] (y down). */
export function tableBoxes(): [number, number, number, number][] {
  return layersOf().flatMap((l) => (l.kind === "table" ? [l.at as [number, number, number, number]] : []));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Reactive `fitTableShown`: re-reads when the layers change or a table is recorded. */
export function useFitTableShown(key: string | undefined): boolean {
  useApp((s) => s.layers); // a layer added, deleted or undone re-renders
  useApp((s) => s.focusedWindowId);
  useSyncExternalStore(subscribe, () => version);
  return fitTableShown(key);
}

/** Test helper: forget every table. */
export function resetFitTables(): void {
  tables.clear();
  emit();
}
