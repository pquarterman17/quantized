// Where every Origin apply starts (F-1613): the view of a NEW plot of the page's sheet, so a page shows the same whichever
// graph the window held before. An apply branch then writes what ITS record holds. It used to be the other way round: each
// branch cleared the fields someone had seen leak, and a field written only when decoded (the plot title, the legend corner)
// kept the previous graph's value.
//
// Applying is a whole-view command, "bring the page back": what an Origin record can carry always comes from the record, also
// over the page the window already shows. So a title the user typed gives way to the page's own, or to none (one undo step
// brings it back). What only the user can set (`USER_FIELDS`, the notes, shapes, shades and lines the apply merges, and the
// entries of `axisLabelStyles` and `statMarks` no record wrote) stays over that same page. Over any other page it goes, and
// the apply says so (`store/originPageHere.ts` has the rule for which window a page opens in). Lazy with the apply bodies.

import type { OriginFigureEntry } from "../lib/originFigures";
import type { PlotView } from "../lib/plotview";
import { ownStatMarks, ownTitleStyles, type PageLayer } from "./originOwnMarks";
import { areOf, listed, ownValueNames } from "./originPageHere";
import { toast } from "./toasts";
import type { AppState } from "./useApp";
import { newGraph } from "./windowDefaults";
import { clearFocusedXBreaks } from "./windowDocuments";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

/** The style sheet the window draws and exports with: a choice for the window, no property of a graph. Never touched. */
const WINDOW_FIELDS = ["plotTemplate"] as const satisfies readonly (keyof PlotView)[];

/** View fields no Origin record carries (no apply ever writes one). */
export const USER_FIELDS = [
  "axisLabelOffsets", "legendFont", "inset", "layers", "axesParked", "panelRowRanges", "panelViews",
  "statHideEmptyLevels", "statShowSummary",
] as const satisfies readonly (keyof PlotView)[];

/** The lists that hold the page's own objects beside the user's: each apply branch swaps the page's and keeps the rest. */
const MERGED_FIELDS = ["annotations", "regionShades", "shapes", "refLines"] as const satisfies readonly (keyof PlotView)[];

/** Rebind the focused window to `datasetId` and give it the view of a new plot of that sheet. `page`: the layers of the page being applied
 *  when the window already shows it (`store/originPageHere.pageHere`, read before anything changed the stage), else null. `asked`: the page
 *  being applied, for a window that cannot say which one it shows. */
export function startOriginView(set: SliceSet, get: SliceGet, datasetId: string, page: readonly PageLayer[] | null, asked: OriginFigureEntry): void {
  const lost = page ? [] : ownValueNames(get(), asked);
  const before = get();
  const was = before.focusedWindowId;
  before.setActive(datasetId);
  // The same page from the row of a layer on another sheet: the switch of sheets has just reset what the user made on it. Put it back.
  if (page && get().focusedWindowId === was)
    set(Object.fromEntries([...USER_FIELDS, ...MERGED_FIELDS, "axisLabelStyles", "statMarks"].map((k) => [k, before[k as keyof AppState]])) as Partial<AppState>);
  set((s) => {
    // no template seed and no remembered technique look: a recovered graph never takes either (store/windowDefaults.ts)
    const fresh: Partial<PlotView> = newGraph(s.datasets.find((d) => d.id === datasetId), undefined, null);
    for (const key of [...WINDOW_FIELDS, ...(page ? [...USER_FIELDS, ...MERGED_FIELDS] : [])]) delete fresh[key];
    if (page) Object.assign(fresh, { axisLabelStyles: ownTitleStyles(s.axisLabelStyles, page), statMarks: ownStatMarks(s.statMarks, page, s.datasets) });
    // The page a panel layout gave the window (`aspectDerived`) is that layout's; a size the user typed stays.
    if (s.pageSetup && !s.pageSetup.aspectDerived) delete fresh.pageSetup;
    // a field that already holds its default keeps its value: an unchanged list is no new list to what draws it
    for (const key of Object.keys(fresh) as (keyof PlotView)[]) if (JSON.stringify(fresh[key]) === JSON.stringify(s[key])) delete fresh[key];
    return { ...fresh, plotWindows: clearFocusedXBreaks(s.plotWindows, s.focusedWindowId) };
  });
  // a pinned window is left as it is: the page went to another one
  if (lost.length && get().focusedWindowId === was) toast(`Your ${listed(lost)} on the graph that was here ${areOf(lost)} taken off. Undo brings the graph back.`, "info");
}
