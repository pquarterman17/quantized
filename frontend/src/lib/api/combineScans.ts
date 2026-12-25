// `/api/combine-scans/combine`: its only consumers are the lazy Combine scans
// window and the transform runner (lib/transformCombine.ts); NOT re-exported
// by lib/api.ts.

import { postJSON } from "./http";

export interface CombineWireScan {
  name: string;
  x: number[];
  y: number[];
  yUnit: "counts" | "rate";
  exposure?: number | number[] | null;
  err?: number[] | null;
  attenuation?: number | number[];
  /** The x resolution of each point, in the x unit. */
  dx?: number[];
  footprintDone?: boolean;
  xUnit: string;
  scale?: number | null;
  bg?: number[];
  /** The cross section, and which scan (file) it is from: both only with `sharedScale`. */
  curve?: string;
  scan?: number;
}

export interface CombineWireOptions {
  bgFactor: number;
  outsideBg: "drop" | "hold";
  footprint: boolean;
  xMode: "theta" | "two_theta" | "q";
  wavelength: number | null;
  beamWidth: number;
  sampleLength: number;
  profile: "tophat" | "gaussian";
  overlap: "join" | "first" | "last" | "both";
  normalize: boolean;
  plateau: [number, number] | null;
  /** One scale per scan for all its curves; absent = one per curve. */
  sharedScale?: boolean;
}

export interface CombineScanInfo {
  name: string;
  n: number;
  scale: number;
  scaleErr: number;
  scaleSource: "reference" | "fitted" | "typed" | "none";
  nOutsideBackground: number;
  nOneSided: number;
  nNegative: number;
}

export interface CombineSeam {
  between: [string, string];
  nPairs: number;
  nSlopeDropped: number;
  factor: number | null;
  err: number;
  /** [x, ratio] of each point used, after the factor: 1 means a clean join. */
  seam: [number, number][];
  /** With one scale for all curves: the curves it was fitted on (`nPairs` is then theirs together). */
  fittedOn?: string[];
}

/** One scan's scale, whichever curves have it (`scan` = its place among the scans sent). */
export interface CombineChainScan {
  scan: number;
  name: string;
  scale: number;
  scaleErr: number;
  scaleSource: CombineScanInfo["scaleSource"];
}

export interface CombineCurve {
  /** With one scale for all curves: every scan in chain order, also one this curve has no points in. */
  allScans?: CombineChainScan[];
  x: number[];
  y: number[];
  err: number[];
  source: number[];
  nPooled: number[];
  dx: (number | null)[];
  scans: CombineScanInfo[];
  order: number[];
  seams: CombineSeam[];
  reference: string;
  notes: string[];
  nNegative: number;
  nOutsideBackground: number;
  /** Each scan after background, footprint and scale: what the joined curve is made of. */
  scanCurves: { name: string; x: number[]; y: number[] }[];
  plateau: { lo: number; hi: number; n: number; value: number; err: number } | null;
}

export function combineScans(
  body: { scans: CombineWireScan[]; backgrounds: CombineWireScan[]; options: CombineWireOptions },
  signal?: AbortSignal,
): Promise<{ curves: Record<string, CombineCurve> }> {
  return postJSON("/api/combine-scans/combine", body, signal);
}
