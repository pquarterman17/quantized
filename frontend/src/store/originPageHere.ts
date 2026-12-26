// What an Origin apply asks of the window it is about to draw in: does it already show this page (`lib/originSamePage`), and does it hold
// anything only the user can have made? And the mark an apply leaves behind. Lazy with the apply bodies.
//
// The rule these serve (F-1613): a value only the user can set is never lost in silence and never lands on another page. Over the same page it
// stays. A window that holds such values and shows another page, or cannot say which page it shows, is left alone: the page opens in its own
// window. Only an explicit Restore over another page draws in place, and then says what it took off (`store/originApplyReset.ts`).

import { figureLayerFamily, type OriginFigureEntry } from "../lib/originFigures";
import { isPageObject, pageInWindow, recordPageShown, type PageInWindow } from "../lib/originSamePage";
import type { PlotView } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { ownStatMarks, ownTitleStyles } from "./originOwnMarks";
import type { AppState } from "./useApp";
import { newGraph, templateSeeds } from "./windowDefaults";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;

/** Import-scoped source datasets the complete graph family may read. */
export function originFigureSourceDatasetIds(entry: OriginFigureEntry, figures: OriginFigureEntry[], datasets: Dataset[]): string[] {
  const siblingSet = new Set(entry.siblingIds);
  const family = figureLayerFamily(entry, figures);
  const ids = new Set<string>();
  const books = new Set<string>();
  for (const member of family.length ? family : [entry]) {
    if (member.datasetId && siblingSet.has(member.datasetId)) ids.add(member.datasetId);
    for (const mappedId of Object.values(member.sourceOverrides ?? {})) {
      if (siblingSet.has(mappedId)) ids.add(mappedId);
    }
    for (const curve of member.figure.curves ?? []) books.add(curve.book);
  }
  for (const ds of datasets) {
    if (!siblingSet.has(ds.id)) continue;
    const book = String((ds.data.metadata ?? {}).origin_book ?? "");
    if (books.has(book)) ids.add(ds.id);
  }
  return [...ids];
}

/** Whether the focused window shows the page `entry` belongs to. */
export function pageHere(s: AppState, entry: OriginFigureEntry): PageInWindow {
  const family = new Set([entry.id, ...figureLayerFamily(entry, s.originFigures).map((m) => m.id)]);
  const sheets = new Set([entry.datasetId ?? "", ...originFigureSourceDatasetIds(entry, s.originFigures, s.datasets)]);
  return pageInWindow(s, family, sheets);
}

/** The layers of the page `entry` belongs to, as `startOriginView` reads them. */
export const pageLayers = (entry: OriginFigureEntry, figures: OriginFigureEntry[]): readonly OriginFigureEntry[] => {
  const family = figureLayerFamily(entry, figures);
  return family.length ? family : [entry];
};

/** Name the page the focused window now shows (`PlotWindow.pageId`: saved, and undone with the apply). */
export function showPage(set: SliceSet, get: () => AppState, figureId: string): void {
  const id = get().focusedWindowId;
  set((s) => ({ plotWindows: s.plotWindows.map((w) => (w.id === id && w.kind === "plot" ? { ...w, pageId: figureId } : w)) }));
  recordPageShown(id, figureId, get().activeId);
}

const WORDS = {
  legendFont: "legend font", axisLabelStyles: "axis title fonts", axisLabelOffsets: "moved axis titles", inset: "inset",
  layers: "inset graphs, pictures and tables", panelRowRanges: "panel ranges", panelViews: "panel settings",
  statMarks: "marks of the statistics plot", statHideEmptyLevels: "statistics options", statShowSummary: "statistics options",
  annotations: "notes", regionShades: "shades", shapes: "shapes", refLines: "reference lines",
} as const satisfies Partial<Record<keyof PlotView, string>>;

/** What the focused window's plot holds that no apply writes, in words; empty when there is nothing. A value a new plot of the sheet starts
 *  with (the default graph template's too) is not the user's, nor is one the page the window names wrote. A window that names none may
 *  show the page `asked` for: a value equal to what that page's records write is the page's, any other is the user's. */
export function ownValueNames(s: AppState, asked?: OriginFigureEntry): string[] {
  const ds = s.datasets.find((d) => d.id === s.activeId);
  const pageId = s.plotWindows.find((w) => w.id === s.focusedWindowId)?.pageId;
  const named = s.originFigures.find((f) => f.id === pageId);
  const entry = named ?? asked;
  const page = entry ? pageLayers(entry, s.originFigures) : [];
  type View = Pick<PlotView, keyof typeof WORDS>;
  const own = (v: View): View => ({ ...v, axisLabelStyles: ownTitleStyles(v.axisLabelStyles, page), statMarks: ownStatMarks(v.statMarks, page, s.datasets, !named) });
  const plain = newGraph(ds, undefined, null);
  const seeded = own(templateSeeds.get(s.focusedWindowId ?? "")?.apply(plain, ds) ?? plain);
  const [mine, fresh] = [own(s), own(plain)];
  const text = (v: unknown): string => JSON.stringify(Array.isArray(v) ? (v as { id: string }[]).filter((o) => !isPageObject(o)) : v) ?? "";
  const keys = Object.keys(WORDS) as (keyof typeof WORDS)[];
  return [...new Set(keys.filter((k) => text(mine[k]) !== text(fresh[k]) && text(mine[k]) !== text(seeded[k])).map((k) => WORDS[k]))];
}

/** "was" for one of the names that say a single thing, else "were". */
export const areOf = (names: readonly string[]): string => (names.length === 1 && ([WORDS.legendFont, WORDS.inset] as string[]).includes(names[0]) ? "was" : "were");

/** "a", "a and b", "a, b and c". */
export const listed = (names: readonly string[]): string => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
