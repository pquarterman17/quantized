// "My list" of the curve lists dialog (wave 53): the colours, dashes and symbols the user saved to start new graphs from.
// A per-machine setting like the other saved looks, so it lives in localStorage, not in a figure; read through the same
// cleaner the saved graphs use (`seriesRamp.sanitizeSeriesRamp` then `seriesRampImpl.cleanLists`), so a hand-edited value
// never draws. Lazy: only the dialog imports it.

import { sanitizeSeriesRamp } from "./seriesRampRead";
import { cleanLists } from "./seriesRampImpl";

export const MY_LISTS_KEY = "qz.myCurveLists";

export interface CurveLists {
  colors?: string[];
  dashes?: string[];
  symbols?: string[];
}

/** The saved list, or null when none is saved (or storage is unavailable). */
export function loadMyLists(storage: Pick<Storage, "getItem"> = localStorage): CurveLists | null {
  try {
    const raw = storage.getItem(MY_LISTS_KEY);
    const ramp = raw ? sanitizeSeriesRamp(JSON.parse(raw)) : null;
    if (!ramp) return null;
    const { colors, dashes, symbols } = cleanLists({ ...ramp, map: undefined });
    return colors || dashes || symbols ? { ...(colors ? { colors } : {}), ...(dashes ? { dashes } : {}), ...(symbols ? { symbols } : {}) } : null;
  } catch {
    return null;
  }
}

/** Save `lists` as "my list" (an empty one clears it). False when storage refused. */
export function saveMyLists(lists: CurveLists, storage: Pick<Storage, "setItem" | "removeItem"> = localStorage): boolean {
  try {
    if (!lists.colors?.length && !lists.dashes?.length && !lists.symbols?.length) storage.removeItem(MY_LISTS_KEY);
    else storage.setItem(MY_LISTS_KEY, JSON.stringify(lists));
    return true;
  } catch {
    return false;
  }
}
