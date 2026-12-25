// Names the window an Origin page is applied to. The apply rebinds the window to the page's data on its way, and a
// rebind names a window after the DATA (`reboundWindowTitle`). So the apply, which every Library open, double-click
// and drop reaches, looks at the window the page LANDED in (the focused one: a new window, or another one when the
// focused window is pinned) and names it after the page, unless it carried a title the user typed or a blank one (it
// already shows the bound data's name). Rides the apply chunk.

import { figureLabel, figureLayerFamily } from "../lib/originFigures";
import { notReadNotices } from "../lib/originLeftOutLayers";
import { withLayerAlone } from "../lib/originLayerAlone";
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
  const family = figureLayerFamily(entry, before.originFigures);
  const lost = get() === before ? null : pageLabelNotice(family, get().composition);
  if (lost) toast(lost, "info");
  const page = before.originFigures.filter((e) => e.stem === entry.stem && e.figure.name === entry.figure.name && e.siblingIds[0] === entry.siblingIds[0]);
  for (const msg of notReadNotices(entry.figure.name, page.map((m) => m.figure))) toast(msg, "info");
  // One layer of a page of several, drawn on its own, is not the page: its export fills the figure as the screen does (F-1650).
  // Only the styles THIS apply wrote: a page that lands elsewhere (a heat map's own window) leaves the plot that is here alone.
  const drew = get().seriesStyles !== before.seriesStyles && !get().composition;
  const alone = drew ? withLayerAlone(get().seriesStyles, family.map((m) => m.figure)) : null;
  // A page laid out as panels gives the window its page (Origin's proportions at a default width, `aspectDerived`). That page
  // is the PANELS' page: a single plot drawn over it afterwards was exported at the other page's shape. A size the user typed stays.
  const stale = drew && get().pageSetup?.aspectDerived === true;
  if (alone || stale) set({ ...(alone ? { seriesStyles: alone } : {}), ...(stale ? { pageSetup: null } : {}) });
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
