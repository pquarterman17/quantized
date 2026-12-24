// Peaks window — the visible peak list as CSV (Export CSV) or TSV (Copy), and
// the d-spacing context for its d (Å) column (UX9-F). Pure: no React, no store.
//
// One table, whichever the window is showing: the fitted peaks once a fit
// exists, else the detected candidates (the same fitted-over-detected choice
// the window's "Label peaks" makes). Values are full precision; a `_1sigma`
// column appears only when some row carries that error (lib/analysisPeakTable's
// rule), and a `review` column only when some row is flagged on screen. The d column is the first-order Bragg d of `center` and appears only
// when the x axis is 2θ in degrees.

import { csvTextCell, tsvCell } from "../../../lib/csvCell";
import { fmtNum } from "../../../lib/format";
import type { PeakFlag } from "../../../lib/peakFitReview";
import { xAxisIsTwoThetaDegrees, xChannelIdentity } from "../../../lib/peakTableFit";
import type { Dataset } from "../../../lib/types";
import { braggD, CU_KA1_A } from "../../../lib/xrdIndex";
import { wavelengthFromMetadata } from "../../../lib/xrdWavelength";
import { scanKind, type ScanKind } from "./peakSource";

/** Scans whose x is not a Bragg angle of the reflections in it: no d column. */
const NO_D_AT_X: ReadonlySet<ScanKind> = new Set(["rocking", "reflectivity", "map"]);

/** λ for the d column, and whether it was assumed (no wavelength in the file) and from which anode. */
export interface DContext { wavelength: number; assumed: boolean; anode?: string }

/** The d column's wavelength, or null when x is not 2θ in degrees or the scan has no d at its x (a rocking
 *  curve, a reflectivity scan, a map). `assumed` is the search's assumed anode (`source` of /find-xrd). */
export function peakDContext(
  ds: Dataset | null | undefined, xKey: number | null, assumed?: { wavelength_a: number | null; anode: string | null; origin?: "file" | "anode" | "none" } | null,
): DContext | null {
  if (!ds || !xAxisIsTwoThetaDegrees(xChannelIdentity(ds.data, xKey))) return null;
  if (NO_D_AT_X.has(scanKind(ds.data.metadata))) return null;
  const meta = wavelengthFromMetadata(ds.data.metadata);
  // The search ran with no source at all (the anode picker says "none"): no wavelength, so no d.
  if (meta == null && assumed?.origin === "none") return null;
  if (meta == null && assumed?.wavelength_a) return { wavelength: assumed.wavelength_a, assumed: true, anode: assumed.anode ?? undefined };
  return { wavelength: meta ?? CU_KA1_A, assumed: meta == null, anode: meta == null ? "Cu" : undefined };
}

/** Header text of the d column (names the assumed source and λ so the number is honest). */
export function dHeader(ctx: DContext): string {
  return ctx.assumed ? `d (Å, assumed ${ctx.anode ?? "Cu"} Kα λ ${ctx.wavelength.toFixed(4)})` : "d (Å)";
}

/** The d cell(s) for one row: none without a context, else the formatted d. */
export function dCells(ctx: DContext | null, center: number): string[] {
  return ctx ? [fmtNum(braggD(center, ctx.wavelength))] : [];
}

/** The fields any peak row may carry (detected `Peak`, `FittedPeak`, or a durable entry). */
export interface ExportPeak {
  center: number;
  height: number;
  fwhm: number;
  area?: number | null;
  localSNR?: number;
  excluded?: boolean;
  areaWindowed?: boolean;
  centerErr?: number | null;
  fwhmErr?: number | null;
  heightErr?: number | null;
  areaErr?: number | null;
}

const num = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "" : String(v);
const usable = (e: unknown): e is number => typeof e === "number" && Number.isFinite(e) && e > 0;

type Col = [string, (p: ExportPeak, i: number) => string];

/** Header + string cells for `peaks` (fitted or detected). `flags[i]`: what the window says about row i. */
export function peakWindowTable(
  peaks: readonly ExportPeak[],
  kind: "fitted" | "detected",
  d: DContext | null,
  flags: readonly (readonly PeakFlag[])[] | null = null,
  /** The fit's own verdict when the window warns about it (lib/peakFitStatus `peakFitVerdict`), one cell on every row. */
  verdict = "",
): { header: string[]; rows: string[][] } {
  const errCol = (name: string, key: "centerErr" | "fwhmErr" | "heightErr" | "areaErr"): Col[] =>
    peaks.some((p) => usable(p[key])) ? [[`${name}_1sigma`, (p) => num(p[key])]] : [];
  const cols: Col[] = [
    ["peak", () => ""],
    ["center", (p) => num(p.center)],
    ...errCol("center", "centerErr"),
    ...(d ? [[d.assumed ? `d_A (lambda ${d.wavelength.toFixed(4)} assumed ${d.anode ?? "Cu"} Ka)` : "d_A", (p) => num(braggD(p.center, d.wavelength))] as Col] : []),
    ["height", (p) => num(p.height)],
    ...errCol("height", "heightErr"),
    ["fwhm", (p) => num(p.fwhm)],
    ...errCol("fwhm", "fwhmErr"),
    ...(kind === "fitted"
      ? [["area", (p) => num(p.area)] as Col, ...errCol("area", "areaErr"),
        ...(peaks.some((p) => p.areaWindowed)
          ? [["area_over", (p) => (p.areaWindowed ? "fit window" : "whole line")] as Col] : []),
        ["included", (p) => (p.excluded ? "false" : "true")] as Col]
      : [["snr", (p) => num(p.localSNR)] as Col]),
    ...(flags?.some((f) => f.length > 0)
      ? [["review", (_p, i) => (flags[i] ?? []).map((f) => f.text).join("; ")] as Col] : []),
    ...(verdict && kind === "fitted" ? [["fit_verdict", () => verdict] as Col] : []),
  ];
  return {
    header: cols.map(([h]) => h),
    rows: peaks.map((p, i) => cols.map(([, get], j) => (j === 0 ? String(i + 1) : get(p, i)))),
  };
}

/** RFC-4180 CSV (header cells formula-neutralized, values are plain numbers or escaped text). */
export function peakWindowCsv(t: { header: string[]; rows: string[][] }): string {
  return `${[t.header.map(csvTextCell).join(","), ...t.rows.map((r) => r.map(csvTextCell).join(","))].join("\n")}\n`;
}

/** Tab-separated, for pasting into a spreadsheet. */
export function peakWindowTsv(t: { header: string[]; rows: string[][] }): string {
  return [t.header, ...t.rows].map((r) => r.map(tsvCell).join("\t")).join("\n");
}
