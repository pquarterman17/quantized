// The palette's "Suggested" group: a short list chosen by what is focused
// (graph, worksheet, map or nothing) and what data is loaded. Command ids only,
// so a rename or a menu move changes nothing here; an id the registry does not
// have, or that cannot run now, is skipped.

import { useApp, type AppState } from "../store/useApp";
import { frontWindow, onScreen } from "./figureTarget";
import { techniqueOf } from "./techniqueDefaults";

export type PaletteFocus = "graph" | "worksheet" | "map" | "nothing";

const BY_FOCUS: Readonly<Record<PaletteFocus, readonly string[]>> = {
  nothing: ["import", "load-sample", "sample-gallery", "open-workspace", "new-workbook", "paste-data", "help"],
  graph: ["curvefit", "peaks", "export-figure", "copy-figure", "autoscale", "baseline", "error-bars"],
  worksheet: ["add-column", "set-column-values", "sort-worksheet", "data-filter", "graph-builder", "export-worksheet"],
  map: ["map-ops", "map-analysis", "map-grid", "roi-cuts", "export-figure", "copy-figure"],
};

/** Added ahead of the graph list for the active dataset's technique. */
const BY_TECHNIQUE: Readonly<Record<string, readonly string[]>> = {
  "magnetometry.mvsh": ["hysteresis"],
  "magnetometry.mvst": ["magtools"],
  "xrd.powder": ["peaks", "reductions-reference"],
  "xrd.rsm": ["rsm"],
  reflectometry: ["reflectivity"],
  sans: ["sans"],
  sims: ["sims"],
};

export const SUGGESTED_LIMIT = 6;

/** The Data window (docked or floating) is the window layout's worksheet, but no plot window. */
const IN_DATA_WINDOW = '[data-wl-window="data"], [data-tool-window="data"]';

/** `opener`: what had the keyboard when the palette opened. */
export function paletteFocus(s: AppState, opener?: Element | null): PaletteFocus {
  if (s.datasets.length === 0) return "nothing";
  if (s.stageTab === "worksheet") return "worksheet";
  if (s.stageTab === "map") return "map";
  if (opener?.closest(IN_DATA_WINDOW)) return "worksheet";
  // The front window, not `focusedWindowId`: that only ever names a plot window (lib/figureTarget).
  const kind = frontWindow(onScreen(s))?.kind;
  return kind === "worksheet" || kind === "map" ? kind : "graph";
}

/** More ids than shown, so unavailable ones can be skipped. */
export function suggestedIds(opener?: Element | null, s: AppState = useApp.getState()): string[] {
  const focus = paletteFocus(s, opener);
  const technique = focus === "graph" ? techniqueOf(s.datasets.find((d) => d.id === s.activeId)) : "generic";
  return [...new Set([...(BY_TECHNIQUE[technique] ?? []), ...BY_FOCUS[focus]])];
}
