// Where every Origin apply starts (F-1613): the view of a NEW plot of the page's sheet, so a page shows the same whichever
// graph the window held before. An apply branch then writes what ITS record holds. It used to be the other way round: each
// branch cleared the fields someone had seen leak, and a field written only when decoded (the plot title, the legend corner)
// kept the previous graph's value.
//
// Applying is a whole-view command, "bring the page back": what an Origin record can carry always comes from the record, also
// over the page the window already shows. So a title the user typed gives way to the page's own, or to none (one undo step
// brings it back). What only the user can set (`USER_FIELDS`, and the notes, shapes, shades and lines the apply merges) stays
// over that same page and goes over any other. Lazy with the apply bodies.

import type { PlotView } from "../lib/plotview";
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

/** Rebind the focused window to `datasetId` and give it the view of a new plot of that sheet. `samePage`: the window
 *  already shows the page being applied (`lib/originSamePage`, read before anything changed the stage). */
export function startOriginView(set: SliceSet, get: SliceGet, datasetId: string, samePage: boolean): void {
  get().setActive(datasetId);
  set((s) => {
    // no template seed and no remembered technique look: a recovered graph never takes either (store/windowDefaults.ts)
    const fresh: Partial<PlotView> = newGraph(s.datasets.find((d) => d.id === datasetId), undefined, null);
    for (const key of [...WINDOW_FIELDS, ...(samePage ? [...USER_FIELDS, ...MERGED_FIELDS] : [])]) delete fresh[key];
    // The page a panel layout gave the window (`aspectDerived`) is that layout's; a size the user typed stays.
    if (s.pageSetup && !s.pageSetup.aspectDerived) delete fresh.pageSetup;
    // a field that already holds its default keeps its value: an unchanged list is no new list to what draws it
    for (const key of Object.keys(fresh) as (keyof PlotView)[]) if (JSON.stringify(fresh[key]) === JSON.stringify(s[key])) delete fresh[key];
    return { ...fresh, plotWindows: clearFocusedXBreaks(s.plotWindows, s.focusedWindowId) };
  });
}
