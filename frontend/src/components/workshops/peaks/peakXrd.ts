// How the Peaks workshop talks to the powder-XRD search and the doublet fits: which
// endpoint a find goes to, and the Kα lines that ride on find / fit requests. Pure -
// metadata in, request pieces out; usePeaks and peakFitEach use it.

import { kaLinesFromMetadata, type KaLines } from "../../../lib/xrdWavelength";
import type { PeakFindParams } from "./peakFindParams";

export interface FindPlan {
  path: "/api/peaks/find" | "/api/peaks/find-xrd";
  /** The request fields beyond x / y. */
  extras: Record<string, unknown>;
}

/** The Kα lines to fit doublets with: the file's own, unless the option is off. */
export function kaFor(metadata: Record<string, unknown> | undefined, on: boolean): KaLines | null {
  return on ? kaLinesFromMetadata(metadata) : null;
}

/** A powder pattern with the residual finder goes to the XRD search (hump / Kα2 screens,
 *  weak neighbours); every other source, and the derivative finders, to the plain /find. */
export function planFind(
  metadata: Record<string, unknown>, overrides: Partial<PeakFindParams>, on: boolean,
): FindPlan {
  const powder = metadata.technique === "xrd.powder";
  if (!powder || (overrides.finder ?? "residual") !== "residual") {
    return { path: "/api/peaks/find", extras: { ...(powder ? { strict_prominence: true } : {}), ...overrides } };
  }
  const { finder: _f, smooth_window: _s, strict_prominence: _p, ...rest } = overrides;
  return { path: "/api/peaks/find-xrd", extras: { ...rest, ...(kaFor(metadata, on) ?? {}) } };
}
