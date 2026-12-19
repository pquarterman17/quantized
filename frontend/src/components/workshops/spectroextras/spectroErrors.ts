// What a Spectroscopy extras output does with the source's bound error columns.
// Self-deconvolution rewrites the spectrum, the onset sheet holds the window and
// two fitted lines, and the 2-D correlation is a map: none has a pointwise error
// that follows from the source's, so none is written and the status says so.

import { errorsNotCarriedNote } from "../../../lib/derivedErrorCarry";
import type { Dataset } from "../../../lib/types";

const WHY: Record<string, string> = {
  fsd: "a self-deconvolved spectrum has no simple pointwise error",
  onset: "the onset sheet's window and fitted lines carry no error",
  corr2d: "a 2-D correlation map has no pointwise error of its own",
};

export function spectroErrorNote(source: Dataset, tab: string): string {
  const why = WHY[tab];
  return why ? errorsNotCarriedNote(source, why) : "";
}
