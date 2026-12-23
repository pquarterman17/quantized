// A one-shot request to open Curve Fit on a model with given start values: an
// imported Origin fit reopened (components/Inspector/OriginFitSessions). The
// values are START values for the table, never a recorded result: nothing is
// written to the worksheet's saved fit, so no fake R2 / errors / curve appear.

export interface CurveFitSeed {
  datasetId: string;
  /** Registry model name. */
  model: string;
  /** Start values in the registry's parameter order. */
  p0: number[];
  fixed?: boolean[];
  lower?: (number | null)[];
  upper?: (number | null)[];
  /** 0-based inclusive worksheet rows; absent = all rows. */
  rows?: [number, number];
  /** Column holding the 1-sigma weights; absent = unweighted. */
  weightChannel?: number;
}

let pending: CurveFitSeed | null = null;
const listeners = new Set<() => void>();

export function seedCurveFit(seed: CurveFitSeed): void {
  pending = seed;
  listeners.forEach((l) => l());
}

/** The pending seed for `datasetId` (a stable object until consumed). */
export function peekCurveFitSeed(datasetId: string | undefined): CurveFitSeed | null {
  return pending && pending.datasetId === datasetId ? pending : null;
}

export function consumeCurveFitSeed(seed: CurveFitSeed): void {
  if (pending === seed) pending = null;
}

export function subscribeCurveFitSeed(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
