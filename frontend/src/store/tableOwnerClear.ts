// A results table made for a dataset that has been removed has no curve to belong to: its saved curve is cleared, in the live plot, every
// window's view and every saved figure (a view that needs the table's panel then leaves it out and says so, as it does for any table that
// does not say). Lazy: loaded with the first graph-layer box (Stage/GraphLayerBox), it then watches the library for a dataset that goes,
// by whichever action removed it. Not an undo step of its own: the removal's undo restores the layers as they were.

import type { PlotView } from "../lib/plotview";
import { plotWindowView, syncPlotWindow } from "./windowDocuments";
import { useApp } from "./useApp";

type Layers = PlotView["layers"];

export function clearTableOwners(ids: readonly string[]): void {
  const gone = new Set(ids);
  const names = (l: Layers[number] | null) => l?.kind === "table" && !!l.curves?.some((c) => gone.has(c.datasetId));
  const named = (ls?: Layers) => Array.isArray(ls) && ls.some(names);
  const clear = (ls: Layers): Layers => ls.map((l) => { if (!names(l)) return l; const { curves: _gone, ...rest } = l as Extract<Layers[number], { kind: "table" }>; return rest; });
  useApp.setState((s) => ({
    ...(named(s.layers) && { layers: clear(s.layers) }),
    plotWindows: s.plotWindows.map((w) => {
      const v = plotWindowView(w);
      return named(v.layers) ? syncPlotWindow(w, { ...v, layers: clear(v.layers) }) : w;
    }),
    editableFigures: s.editableFigures.map((d) => (named(d.plot.view.layers) ? { ...d, plot: { ...d.plot, view: { ...d.plot.view, layers: clear(d.plot.view.layers) } } } : d)),
  }));
}

let seen = new Set(useApp.getState().datasets.map((d) => d.id));
let last = useApp.getState().datasets;
useApp.subscribe((s) => {
  if (s.datasets === last) return;
  last = s.datasets;
  const now = new Set(s.datasets.map((d) => d.id));
  const removed = [...seen].filter((id) => !now.has(id));
  seen = now;
  if (removed.length) clearTableOwners(removed);
});
