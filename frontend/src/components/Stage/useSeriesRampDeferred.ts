// The half of `./useSeriesRamp` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./useSeriesRamp` re-exports it, so importers name that module.

import type { FigureDocument } from "../../lib/figureDocument";
import { useMarksVersion } from "../../lib/marksLoader";
import type { RampView } from "../../lib/seriesRampImpl";
import type { Dataset, SeriesStyle } from "../../lib/types";
import { rampedOrRaw } from "./useSeriesRamp";

/** A window's ramped styles, from its own view. */
export function useRampedStyles(view: RampView, dataset: Dataset | null | undefined, doc: FigureDocument | undefined): Record<number, SeriesStyle> {
  useMarksVersion();
  return rampedOrRaw(view, dataset, doc);
}
