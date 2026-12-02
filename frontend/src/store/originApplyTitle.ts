// Names the window an Origin page is applied to. A window opened for a page is titled with the page's label
// (`figureLabel`, "Graph3 — Si (004)"), which is neither blank nor the dataset's name: the rebind rule
// (`reboundWindowTitle`) took it for a title the user typed and kept it over the NEXT page applied to the same window.
// So the apply, which every Library open, double-click and drop reaches, decides FIRST whether the title is a
// computed one (the dataset's name, or any page's label) and, if so, names the window after the page it now shows.
// A title the user typed, and a blank one (it already shows the bound data's name), stay. Rides the apply chunk.

import { figureLabel, type OriginFigureEntry } from "../lib/originFigures";
import { dedupeWindowTitle, displayedWindowTitle, isDefaultWindowTitle } from "../lib/plotWindows";
import type { runOriginFigureApply } from "./originApplyRun"; // type only: the body is reached through `libs`

type Args = Parameters<typeof runOriginFigureApply>;

export function runOriginFigureApplyTitled(...a: Args): void {
  const [set, get, , entry, , opts, libs] = a;
  const before = get();
  const win = before.plotWindows.find((w) => w.id === before.focusedWindowId);
  const dsName = before.datasets.find((d) => d.id === win?.datasetId)?.name;
  const computed =
    !opts?.newWindow && win?.kind === "plot" && win.title !== "" &&
    (isDefaultWindowTitle(win.title, dsName) || before.originFigures.some((f) => isDefaultWindowTitle(win.title, figureLabel(f))));
  libs.runOriginFigureApply(...a);
  if (!computed) return;
  const s = get();
  const title = dedupeWindowTitle(
    figureLabel(entry as OriginFigureEntry),
    s.plotWindows.filter((w) => w.id !== win.id).map((w) => displayedWindowTitle(w, s.datasets)),
  );
  const now = s.plotWindows.find((w) => w.id === win.id);
  if (now && now.title !== title) set((st) => ({ plotWindows: st.plotWindows.map((w) => (w.id === win.id ? { ...w, title } : w)) }));
}
