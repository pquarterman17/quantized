// How the Peaks workshop talks to the powder-XRD search and the doublet fits: which endpoint a find
// goes to, and the source lines that ride on the find request. Pure - metadata in, request pieces out;
// usePeaks and peakFitEach use it.

import { directionField, type PeakDirection } from "../../../lib/peakDirection";
import { kaLinesFromMetadata, wavelengthFromMetadata, type KaLines } from "../../../lib/xrdWavelength";
import type { PeakFindParams } from "./peakFindParams";
import { isSpectrum, scanKind, xrdSearchDefault } from "./peakSource";

export interface FindPlan {
  path: "/api/peaks/find" | "/api/peaks/find-xrd";
  /** The request fields beyond x / y. */
  extras: Record<string, unknown>;
  /** The search used an anode nobody declared (Cu unless the user chose another). */
  assumed: boolean;
}

/** What the user has chosen for the search: the doublet option, the assumed anode ("off" = none), and whether
 *  to run the powder search on data not typed as powder (undefined = the default for the data). */
export interface XrdPrefs { doublet: boolean; anode: string; search?: boolean }

/** The Kα lines to fit doublets with: the file's own, unless the option is off. */
export function kaFor(metadata: Record<string, unknown> | undefined, on: boolean): KaLines | null {
  return on ? kaLinesFromMetadata(metadata) : null;
}

/** The source fields of a find: the file's lines (always win), else its single wavelength, else the assumed anode. */
function sourceFields(metadata: Record<string, unknown>, p: XrdPrefs): { fields: Record<string, unknown>; assumed: boolean } {
  const lines = kaLinesFromMetadata(metadata);
  const wavelength = wavelengthFromMetadata(metadata);
  const doublet = p.doublet ? {} : { doublet: false };
  if (lines) return { fields: { ...lines, ...doublet }, assumed: false };
  if (wavelength !== null) return { fields: { wavelength_a: wavelength, ...doublet }, assumed: false };
  if (p.anode === "off") return { fields: {}, assumed: false };
  return { fields: { anode: p.anode, ...doublet }, assumed: true };
}

/** A spectrum is searched with the separation its own bands need (calc/peak_neighbours.py). */
export const spectrumField = (metadata: Record<string, unknown> | undefined): { close_neighbours?: true } =>
  (isSpectrum(metadata) ? { close_neighbours: true } : {});

/** A powder pattern with the residual finder goes to the XRD search (hump / Kα2 / satellite screens, weak
 *  neighbours); a rocking curve, a reflectivity scan, other data and the derivative finders go to the plain /find. */
export function planFind(
  metadata: Record<string, unknown>, overrides: Partial<PeakFindParams>, prefs: XrdPrefs, direction: PeakDirection = "up",
): FindPlan {
  const kind = scanKind(metadata);
  const powder = prefs.search ?? xrdSearchDefault(metadata);
  // The powder search has no dips (its hump, Kα2 and satellite screens are for peaks): Down takes the plain find.
  if (direction === "down") {
    return { path: "/api/peaks/find", extras: { ...overrides, ...directionField(direction), ...spectrumField(metadata) }, assumed: false };
  }
  if (!powder || kind === "rocking" || (overrides.finder ?? "residual") !== "residual") {
    const strict = kind === "powder" || kind === "rocking";
    return { path: "/api/peaks/find", extras: { ...(strict ? { strict_prominence: true } : {}), ...overrides, ...spectrumField(metadata) }, assumed: false };
  }
  const { finder: _f, smooth_window: _s, strict_prominence: _p, ...rest } = overrides;
  const src = sourceFields(metadata, prefs);
  return { path: "/api/peaks/find-xrd", extras: { ...rest, ...src.fields }, assumed: src.assumed };
}
