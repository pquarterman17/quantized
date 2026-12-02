// The tool recipes an OUTPUT worksheet's recorded settings give back (lane reopen-outputs): "Open in Time series" and
// "Open in Fit model" restore the tool's own controls from the settings the commit recorded beside the result
// (`parameters.settings`, the `ReopenSeed` of lib/committedOutputReopen), through the SAME recipe types and parsers the
// snapshot results reopen with. Pure: no store, no React.
//
// FAIL CLOSED: a record that does not parse, or that names a column the source no longer has, gives null, and the reopen
// then opens nothing (the tool would otherwise start on controls the result never ran with).

import type { ReopenSeed } from "./committedOutputReopen";
import type { SaveColumnOptions } from "./fitModelColumns";
import { parseFitModelRecipe, type FitModelRecipe } from "./fitModelRecipe";
import { parseTimeSeriesRecipe, type TimeSeriesRecipe } from "./toolResultKinds";
import type { Dataset } from "./types";

/** Time series writes `{ tab, col, allowIrregular, options }`; the snapshot recipe names the tab `tool`. */
export function timeSeriesRecipeOfSettings(settings: ReopenSeed | null, source?: Dataset): TimeSeriesRecipe | null {
  if (!settings) return null;
  return parseTimeSeriesRecipe({ tool: settings["tab"], col: settings["col"], allowIrregular: settings["allowIrregular"], options: settings["options"] }, source);
}

/** One recorded term key ("2,2,5": the sorted column keys, a repeat is a power), or null. */
function termOfKey(key: unknown): number[] | null {
  if (typeof key !== "string" || !/^-?\d+(,-?\d+)*$/.test(key)) return null;
  return key.split(",").map(Number);
}

/** Fit model's Save columns writes the model question (`fitModelQuestion`) beside the column options: the response, the
 *  order-free term keys, the centring flag, and `"column:kind"` strings. Terms come back in key order, which is the same
 *  model (the term key is order-free); the kinds and the text digest come back as recorded. */
export function fitModelRecipeOfSettings(settings: ReopenSeed | null, source?: Dataset): FitModelRecipe | null {
  if (!settings) return null;
  const keys = settings["terms"];
  const terms = Array.isArray(keys) ? keys.map(termOfKey) : null;
  const pairs = settings["kinds"];
  if (!terms || terms.some((term) => term === null) || !Array.isArray(pairs)) return null;
  const kinds: Record<string, unknown> = {};
  for (const pair of pairs) {
    const at = typeof pair === "string" ? pair.lastIndexOf(":") : -1;
    if (typeof pair !== "string" || at <= 0) return null;
    kinds[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return parseFitModelRecipe({
    responseCol: settings["responseCol"], terms, kinds, center: settings["center"],
    ...(typeof settings["textDigest"] === "string" ? { textDigest: settings["textDigest"] } : {}),
  }, source);
}

/** The Save columns options (residual, intervals) an output was saved with, from its recorded settings, or null when the
 *  record does not hold all three (the section then keeps its own defaults rather than guessing). */
export function saveColumnsOfSettings(settings: ReopenSeed | null): SaveColumnOptions | null {
  if (!settings) return null;
  const { residual, meanInterval, individualInterval } = settings;
  return typeof residual === "boolean" && typeof meanInterval === "boolean" && typeof individualInterval === "boolean"
    ? { residual, meanInterval, individualInterval } : null;
}
