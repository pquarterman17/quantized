// The palette's "@" mode: the project's datasets, graphs and results by name.
// Each entry is an Action (perEntity, so it is never recorded as a recent
// command): Enter brings the item to the front.

import type { Action } from "../store/commands";
import { useApp, type AppState } from "../store/useApp";
import { focusRef, reopenRef } from "../store/windowLayoutActions";
import { fuzzy } from "./fuzzy";
import { displayedWindowTitle } from "./plotWindows";
import { plotIntentStageTab } from "./stagetab";

export function entityActions(s: AppState = useApp.getState()): Action[] {
  const item = (id: string, group: string, label: string, description: string, run: () => void): Action => ({
    id: `entity.${id}`,
    group,
    label,
    description,
    perEntity: true,
    run,
  });
  const app = () => useApp.getState();
  const showPlot = () => app().setStageTab("plot");
  // A minimized (or, in the windows layout, closed) window is put back on
  // screen first: focusing alone would aim commands at a graph nobody sees.
  const showWindow = (id: string) => {
    showPlot();
    if (app().layoutMode === "windows") {
      reopenRef(`plot:${id}`);
      focusRef(`plot:${id}`);
      return;
    }
    // Checked first: restoreWindow records an undo step even when it does nothing.
    if (app().plotWindows.find((w) => w.id === id)?.winState === "minimized") app().restoreWindow(id);
    app().focusWindow(id);
  };
  return [
    ...s.datasets.map((d) =>
      item(`dataset.${d.id}`, "Datasets", d.name, d.data.labels.length === 1 ? "1 data column" : `${d.data.labels.length} data columns`, () => {
        app().setActive(d.id);
        // Plot intent, from the live record: a 2-D map opens in the Map view (lib/stagetab).
        const live = app().datasets.find((x) => x.id === d.id);
        if (live) app().setStageTab(plotIntentStageTab(live));
        app().requestReveal(d.id);
      }),
    ),
    ...s.plotWindows.map((w) => {
      const kind = w.kind === "plot" ? "Open window" : `${w.kind[0].toUpperCase()}${w.kind.slice(1)} window`;
      return item(`window.${w.id}`, "Graphs", displayedWindowTitle(w, s.datasets), kind, () => showWindow(w.id));
    }),
    ...(s.figureDocs ?? []).map((f) => item(`figure.${f.id}`, "Graphs", f.name, "Saved figure", () => app().openFigureDoc(f.id))),
    ...s.analysisResults.map((r) =>
      item(`result.${r.id}`, "Results", r.name, r.producer.label, () => useApp.setState({ openAnalysisResultId: r.id })),
    ),
    ...(s.reports ?? []).map((r) => item(`report.${r.id}`, "Results", r.name, "Report", () => app().setOpenReport(r.id))),
  ];
}

/** Exact, prefix, word start, substring, then subsequence; 0 = no match. */
function nameScore(name: string, q: string): number {
  const n = name.toLowerCase();
  if (n === q) return 5;
  if (n.startsWith(q)) return 4;
  const at = n.indexOf(q);
  if (at >= 0) return /[\s_\-.()]/.test(n[at - 1]) ? 3 : 2;
  return q.length >= 3 && fuzzy(q, n) ? 1 : 0;
}

/** Best first; equal matches keep their order. */
export function rankEntities(entities: readonly Action[], query: string): Action[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...entities];
  return entities
    .map((a) => ({ a, score: nameScore(a.label, q) }))
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)
    .map((x) => x.a);
}
