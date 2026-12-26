// The half of `./waterfallOffset` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./waterfallOffset` re-exports it, so importers name that module.

import { _liveSpan } from "./waterfallOffset";

/** The focused canvas' span for `datasetId`, or null when no XY canvas is
 *  showing that dataset. The id check is the guard for `exportActive`'s
 *  documented refocus race (`figureSpecStage.buildStageFigureSpec`): a span measured
 *  from a DIFFERENT dataset's payload must never silently stagger this one.
 *  `key: "xSpan"` reads the X step's span instead, behind the same guard. */
export function readLiveWaterfallSpan(datasetId: string, key: "span" | "xSpan" | "logSpan" = "span"): number | null {
  return _liveSpan && _liveSpan.datasetId === datasetId ? (_liveSpan[key] ?? null) : null;
}
