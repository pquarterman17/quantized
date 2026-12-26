// The half of `./trash` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./trash` re-exports it, so importers name that module.

import type { FigureDoc } from "../lib/figuredoc";
import { byteSize, dataStructByteEstimate } from "./trash";

/** Same rule for a legacy `figureDoc` entry (`dataSnapshot`). */
export function figureDocByteEstimate(doc: FigureDoc): number {
  const { dataSnapshot, ...rest } = doc;
  return dataSnapshot ? byteSize(rest) + dataStructByteEstimate(dataSnapshot) : byteSize(doc);
}
