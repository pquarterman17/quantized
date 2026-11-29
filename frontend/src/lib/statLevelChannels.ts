// Which columns the Stat Stage's colour / size pickers read as levels (split out of `statstage.ts`, at its ceiling).

import { isCategoricalChannel } from "./categorical";
import { isCategorical } from "./modeling";
import type { Dataset } from "./types";

/** The columns whose values are LEVELS to the colour / size pickers, never a magnitude: a text-coded column (it has a
 *  level table) and a numeric one the user typed nominal / ordinal through `channelTypes`. A column that is only
 *  inferred to be discrete stays numeric (a gradient): categorical there is the user's word, not a guess. */
export function levelChannels(ds: Dataset | null): number[] {
  if (!ds) return [];
  const typed = (c: number) => ds.channelTypes?.[c] !== undefined && isCategorical(ds.channelTypes[c]);
  return ds.data.labels.flatMap((_, c) => (isCategoricalChannel(ds.data, c) || typed(c) ? [c] : []));
}
