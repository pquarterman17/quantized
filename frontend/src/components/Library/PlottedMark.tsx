// "This row is on the graph" (GUI_REDESIGN_PLAN section 3, row 4): a glyph on
// rows whose data the focused graph window draws, so it never rests on colour
// alone (WCAG 1.4.1).

import type { Dataset } from "../../lib/types";
import { useApp, type AppState } from "../../store/useApp";

// Built once per state, not once per row.
let cache: { datasets: Dataset[]; windows: AppState["plotWindows"]; focused: string | null; active: string | null; ids: Set<string> } | null = null;

/** The datasets the focused graph draws: its own, or a live graph's sources. */
function plottedIds(s: AppState): Set<string> {
  const { datasets, plotWindows: windows, focusedWindowId: focused, activeId: active } = s;
  if (cache && cache.datasets === datasets && cache.windows === windows && cache.focused === focused && cache.active === active) return cache.ids;
  const win = windows.find((w) => w.id === focused);
  const own = win?.kind === "panel" ? (win.panel?.datasetIds ?? []) : [(win?.kind === "plot" || win?.kind === "map" ? win.datasetId : null) ?? active];
  const ids = new Set<string>();
  for (const id of own) {
    const dataset = datasets.find((d) => d.id === id);
    if (!dataset) continue;
    ids.add(dataset.id);
    for (const curve of dataset.linkedCurves ?? []) ids.add(curve.datasetId);
  }
  cache = { datasets, windows, focused, active, ids };
  return ids;
}

export default function PlottedMark({ ids }: { ids: (s: AppState) => string[] }) {
  const on = useApp((s) => {
    const plotted = plottedIds(s);
    return ids(s).some((id) => plotted.has(id));
  });
  if (!on) return null;
  return (
    <span className="qzk-plotted-mark" role="img" aria-label="Plotted in the current graph" title="Plotted in the current graph">
      ◉
    </span>
  );
}
