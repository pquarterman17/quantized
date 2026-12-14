// A cross-worksheet (two-source) spectral recipe holds ONE ROW WINDOW PER SHEET (owner decision 2026-12-13): the first
// sheet's is `recipe.fitRange`, the second's is `recipe.secondarySource.fitRange`. Row numbers mean different points on
// the two sheets, so neither window is ever applied to the other sheet, a refusal names the sheet it is about, and each
// follows ITS OWN sheet's row edits (store/recipeRowShift). Absent = the whole sheet. A window is the same shape as the
// first sheet's (`SignalRange`): an X span in THAT sheet's own X units, or its worksheet rows, plus picked rows (an X span
// and picked rows combine; rows and an X span are one or the other, as in the first sheet's range section). Pure: no store.

import { fitRangeText } from "./analysisRangeRule";
import { signalRecipeInputData, type SignalInputRows } from "./signalRecipe";
import { rangeAsItem, rangedInputOf, signalRangeSet, SPECTRAL_NEED, type SignalRange } from "./signalRange";
import type { SpectralAnalysisRecipe } from "./spectralWorkbench";
import type { DataStruct, Dataset } from "./types";

/** The part of a recipe that says how to read the SECOND worksheet. */
interface SecondRead {
  inputRows?: SignalInputRows;
  secondarySource?: { fitRange?: SignalRange };
}

/** The rows of the second worksheet a recipe reads: its own window, else the same row choice as the first sheet
 *  (every row, or the analysis view). The first sheet's window is never applied here. Throws, naming the sheet, when
 *  the window no longer fits (never the whole sheet). */
export function secondaryRecipeInputData(recipe: SecondRead, secondary: Dataset): DataStruct {
  const window = recipe.secondarySource?.fitRange;
  if (!window) return signalRecipeInputData({ inputRows: recipe.inputRows }, secondary);
  return rangedInputOf("Second worksheet", secondary, window, SPECTRAL_NEED).input;
}

/** `recipe` with the second worksheet's window set (undefined clears it). A recipe with no second source is returned as is. */
export function withSecondaryWindow(recipe: SpectralAnalysisRecipe, window: SignalRange | undefined): SpectralAnalysisRecipe {
  if (!recipe.secondarySource) return recipe;
  const { fitRange: _held, ...rest } = recipe.secondarySource;
  return { ...recipe, secondarySource: window ? { ...rest, fitRange: window } : rest };
}

/** What one sheet's window reads, in words: "scan: rows 11 – 40 · 30 of 200 rows read", "ref: X 2 – 5 s · 4 of 80 rows read",
 *  "ref: 6 picked rows · 6 of 80 rows read". Truthful about the sheet it names: `read` is the count the run actually takes
 *  from THAT sheet; `xUnit` is that sheet's own X unit (omitted when it has none). */
export function sheetWindowLine(name: string, window: SignalRange | undefined, sheetRows: number, read: number, xUnit = ""): string {
  const set = signalRangeSet(window);
  const parts: string[] = [];
  const spans = fitRangeText(rangeAsItem(window ? { ...window, rowIds: undefined } : undefined));
  if (spans) parts.push(window?.x && xUnit ? `${spans} ${xUnit}` : spans);
  if (window?.rowIds?.length) parts.push(`${window.rowIds.length} picked row${window.rowIds.length === 1 ? "" : "s"}`);
  const what = set ? parts.join(" · ") : "whole sheet";
  return `${name}: ${what} · ${read.toLocaleString()} of ${sheetRows.toLocaleString()} rows read`;
}
