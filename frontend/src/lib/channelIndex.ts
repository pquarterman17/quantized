// Which Y keys name a real channel of a dataset: ONE predicate (`plotColumnOps.isChannelIndex`) for the reader that
// drops the rest (`plotdata.effectiveChannels`) and for the notice that says why a plot is empty (`allYKeysStale`).

import { isChannelIndex } from "./plotColumnOps";


/** True when the view names Y keys and NONE of them is a channel: the plot is empty because its saved Y columns are
 *  gone, not because nothing was asked for (`[]` has its own notice, null means the default channels). */
export const allYKeysStale = (yKeys: readonly number[] | null | undefined, channelCount: number): boolean =>
  !!yKeys && yKeys.length > 0 && !yKeys.some((c) => isChannelIndex(c, channelCount));
