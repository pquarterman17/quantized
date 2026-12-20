// What kind of 1-D scan a dataset is, for the Peaks workshop: whether the powder-XRD search applies,
// what a refused scan is, and which source lines a find or fit uses. Pure - metadata in, answers out.

import type { XrdSourceInfo } from "../../../lib/api/peaks";
import type { KaLines } from "../../../lib/xrdWavelength";
import { fmtNum } from "../../../lib/format";
import { kaLinesFromMetadata } from "../../../lib/xrdWavelength";

export type ScanKind = "powder" | "rocking" | "reflectivity" | "map" | "other";

/** The scan's kind from the tags the parsers write (technique, scan_kind, is2D). */
export function scanKind(metadata: Record<string, unknown> | undefined): ScanKind {
  const m = metadata ?? {};
  if (m.technique === "xrd.rsm" || m.is2D === true) return "map";
  if (m.technique === "reflectometry" || m.scan_kind === "reflectivity") return "reflectivity";
  if (m.scan_kind === "rocking") return "rocking";
  return m.technique === "xrd.powder" ? "powder" : "other";
}

/** An optical spectrum (infrared, Raman, UV-vis): its bands can sit closer than the default peak separation. */
export const isSpectrum = (metadata: Record<string, unknown> | undefined): boolean =>
  typeof metadata?.technique === "string" && metadata.technique.startsWith("spectroscopy");

const TWO_THETA = /(^|[^a-z])(2\s*[-_ ]?\s*theta|two\s*[-_ ]?\s*theta|2\s*θ|2θ|2th)([^a-z]|$)/i;
const DEGREES = /^(deg|degree|degrees|°)?$/i;

/** Is the X axis NAMED a 2θ angle (and in degrees)? A bare "X" is not clearly anything. */
export function xLooksLikeTwoTheta(metadata: Record<string, unknown> | undefined): boolean {
  const m = metadata ?? {};
  const name = String(m.x_column_long || m.x_column_name || "");
  const unit = String(m.x_column_unit ?? "").trim();
  return TWO_THETA.test(name) && DEGREES.test(unit);
}

/** Whether the powder search applies without the user asking: typed powder, or generic data whose X is clearly 2θ. */
export function xrdSearchDefault(metadata: Record<string, unknown> | undefined): boolean {
  const kind = scanKind(metadata);
  return kind === "powder" || (kind === "other" && xLooksLikeTwoTheta(metadata));
}

/** Why a find is refused, or null: a 2-D map has no single pattern to search. */
export function refusalFor(metadata: Record<string, unknown> | undefined): string | null {
  return scanKind(metadata) === "map"
    ? "This is a 2-D map (area detector or mesh), not a single scan, so there is no one pattern to search; cut a line out of the map first."
    : null;
}

/** The tied-doublet lines a FIT uses: what the search used (it measured whether the data carry a Kα2),
 *  else the file's own lines when the option is on. */
export function fitLines(
  info: XrdSourceInfo | null, metadata: Record<string, unknown> | undefined, on: boolean,
): KaLines | null {
  if (info) {
    const s = info.source;
    if (!on || !s.doublet || s.ka1_a == null || s.ka2_a == null) return null;
    return { ka1_a: s.ka1_a, ka2_a: s.ka2_a, ...(s.ka2_ratio != null ? { ka2_ratio: s.ka2_ratio } : {}) };
  }
  return on && scanKind(metadata) !== "rocking" ? kaLinesFromMetadata(metadata) : null;
}

/** A centroided (stick) spectrum: the parser marked it a list of peaks (a JCAMP peak table, an SPC m/z list),
 *  not a sampled curve, so each point is already one line and has no width to measure. */
export const isStickList = (metadata: Record<string, unknown> | undefined): boolean =>
  metadata?.default_trace === "Scatter" && metadata.is2D !== true;

/** Why a stick spectrum has no peaks to find, with its tallest sticks (by height) named so the user
 *  still gets the list: null when the data are not a stick list, so a profile spectrum is never told this. */
export function stickNote(
  metadata: Record<string, unknown> | undefined, x: readonly number[], y: readonly number[], top = 5,
): string | null {
  if (!isStickList(metadata) || x.length === 0) return null;
  const order = x.map((_, i) => i).filter((i) => Number.isFinite(y[i])).sort((a, b) => y[b]! - y[a]!).slice(0, top);
  const tallest = order.map((i) => `${fmtNum(x[i]!)} (${fmtNum(y[i]!)})`).join(", ");
  return (
    `No peaks to find: this is a centroided (stick) spectrum, each of its ${x.length} points is already one line with no width, ` +
    `and a peak search needs a peak at least 4 samples wide. Tallest sticks (x, height): ${tallest}.`
  );
}

/** Said when the automatic width limit listed nothing and a wider one found a broad band. */
export const widenedNote = (from: number, to: number): string =>
  `No narrow peak was found, so the width limit was widened from ${fmtNum(from)} to ${fmtNum(to)} to list a broad band.`;

/** The empty-list message: "No peaks found." only when no candidate was removed; otherwise say so. */
export function noPeaksText(notListed: number): string {
  return notListed > 0
    ? `No peaks listed: ${notListed} candidate${notListed === 1 ? " was" : "s were"} not listed, see below.`
    : "No peaks found.";
}
