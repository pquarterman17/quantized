// What the Peak analyzer's find knows about the data's X-ray source and the user's XRD choices, read from the
// SAME stores the Peaks workshop's Find peaks reads (the Kα1/Kα2 and anode preferences, the per-dataset powder-search
// switch), so one scan is searched by one rule in both tools (`peaks/peakXrd.planFind`). Read at call time with
// `getState`: a find is an action, and none of these may re-run it on change.

import type { Dataset } from "../../../lib/types";
import { usePeakKa2Pref } from "../../../store/peakKa2Pref";
import { usePeakXrdSearch } from "../../../store/peakXrdSearch";
import type { FindSource } from "./recipeSteps";

export function findSourceOf(ds: Dataset | null | undefined): FindSource | undefined {
  if (!ds) return undefined;
  const pref = usePeakKa2Pref.getState();
  return { metadata: ds.data.metadata, prefs: { doublet: pref.on, anode: pref.anode, search: usePeakXrdSearch.getState().byId[ds.id] } };
}
