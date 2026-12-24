// Names the window an Origin page is applied to. The apply rebinds the window to the page's data on its way, and a
// rebind names a window after the DATA (`reboundWindowTitle`). So the apply, which every Library open, double-click
// and drop reaches, looks at the window the page LANDED in (the focused one: a new window, or another one when the
// focused window is pinned) and names it after the page, unless it carried a title the user typed or a blank one (it
// already shows the bound data's name). Rides the apply chunk.

import { figureLabel, figureLayerFamily } from "../lib/originFigures";
import { dedupeWindowTitle, displayedWindowTitle, isDefaultWindowTitle } from "../lib/plotWindows";
import { mapPageTarget } from "./originApplyMapPage";
import { pageLabelNotice } from "./originPageLabelNotice";
import { toast } from "./toasts";
import type { runOriginFigureApply } from "./originApplyRun"; // type only: the body is reached through `libs`

type Args = Parameters<typeof runOriginFigureApply>;

export function runOriginFigureApplyTitled(...a: Args): void {
  const [set, get, , entry, , , libs] = a;
  const before = get();
  libs.runOriginFigureApply(...a);
  const lost = get() === before ? null : pageLabelNotice(figureLayerFamily(entry, before.originFigures), get().composition);
  if (lost) toast(lost, "info");
  // A heat-map page lands in its own map window, never in the focused plot window: none is renamed for it.
  if (mapPageTarget(get, entry, libs)) return;
  const s = get();
  const id = s.focusedWindowId;
  const was = before.plotWindows.find((w) => w.id === id); // none: the apply made this window
  const dsName = before.datasets.find((d) => d.id === was?.datasetId)?.name;
  if (was && (was.kind !== "plot" || was.title === "" || !isDefaultWindowTitle(was.title, dsName, before.originFigures))) return;
  const title = dedupeWindowTitle(
    figureLabel(entry),
    s.plotWindows.filter((w) => w.id !== id).map((w) => displayedWindowTitle(w, s.datasets)),
  );
  if (s.plotWindows.some((w) => w.id === id && w.title !== title)) set((st) => ({ plotWindows: st.plotWindows.map((w) => (w.id === id ? { ...w, title } : w)) }));
}
