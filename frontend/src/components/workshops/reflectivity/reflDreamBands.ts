// Reflectivity fit — the DREAM credible bands as library datasets (P2.2 slice
// 4). Pure: no React, no store. "Add uncertainty bands" turns a live run's
// R(Q) and SLD(z) percentile bands into datasets named, placed and
// provenanced for the fit exactly like "Add fit curves" (reflFitCurves.ts
// `curveDatasetFor`: `metadata.reflFit` points back at the record), with the
// band's own provenance beside it in `metadata.band`. The plot draws a band
// natively as a fill between two series (SeriesStyle `fill: {vs}`, MAIN #13),
// so the band plot is opened with the 95% and 68% pairs filled.

import type { ReflPosteriorResult } from "../../../lib/api/reflectivity";
import type { Dataset, SeriesStyle } from "../../../lib/types";
import { curveDatasetFor, magneticTag, type CurveDataset } from "./reflFitCurves";
import { DEPTH_AXIS, Q_AXIS, sldTag } from "./reflAxisMeta";
import type { ReflFitRecord } from "./reflFitRecord";

/** R band columns: the measured R, then the model's percentiles. */
export const R_BAND_LABELS = ["R", "R median", "R 2.5%", "R 97.5%", "R 16%", "R 84%"];
/** SLD band columns: the percentiles of the profile. */
export const SLD_BAND_LABELS = ["SLD median", "SLD 2.5%", "SLD 97.5%", "SLD 16%", "SLD 84%"];

/** The band plot's fills, keyed by channel: 2.5% to 97.5%, then 16% to 84%. */
export const R_BAND_FILLS: Record<number, SeriesStyle> = { 2: { fill: { vs: 3 } }, 4: { fill: { vs: 5 } } };

/** Magnetic band columns: nuclear SLD, magnetic SLD and the angle, each as median, 2.5 %, 97.5 %, 16 % and 84 %. */
export const MAGNETIC_BAND_LABELS = ["nuclear", "magnetic", "angle"].flatMap((w) => ["median", "2.5%", "97.5%", "16%", "84%"].map((p) => `${w} ${p}`));

const nan = (v: number | null | undefined): number => v ?? Number.NaN;

/** The library datasets for a run's bands: one per channel (Q, then
 *  `R_BAND_LABELS`) and one per spin state's SLD profile. */
export function bandDatasets(
  res: Pick<ReflPosteriorResult, "r_bands" | "sld_bands" | "convergence"> & Partial<Pick<ReflPosteriorResult, "magnetic_bands" | "misfit">>,
  record: ReflFitRecord,
  datasets: readonly Dataset[],
  ranAt: string,
): CurveDataset[] {
  const out = curveDatasetFor(record, datasets);
  const c = res.convergence;
  const band = { percentiles: [2.5, 16, 50, 84, 97.5], draws: c.n_band_draws, ranAt, converged: c.converged, rhatMax: c.rhat_max, ...(res.misfit ? { misfit: res.misfit.message } : {}) };
  const many = res.r_bands.length > 1;
  return [
    ...res.r_bands.map((b, i) => ({
      part: "r-band" as const,
      name: `${out.base} R band${many ? ` (${b.spin ?? `channel ${i + 1}`})` : ""}`,
      placement: out.placement,
      data: {
        time: b.q,
        values: b.q.map((_, k) => [b.r[k], nan(b.median[k]), nan(b.lo95[k]), nan(b.hi95[k]), nan(b.lo68[k]), nan(b.hi68[k])]),
        labels: [...R_BAND_LABELS],
        units: R_BAND_LABELS.map(() => ""),
        metadata: out.metadata({ ...Q_AXIS, spin: b.spin, channel: i + 1, band }),
      },
    })),
    ...(res.magnetic_bands ?? []).map((b, i, all) => ({
      part: "magnetic-band" as const,
      name: `${out.base} magnetic band${magneticTag(all, b, i)}`,
      placement: out.placement,
      data: {
        time: b.z,
        values: b.z.map((_, k) => (["nuclear", "magnetic", "angle"] as const).flatMap((w) => [b[w].median[k], b[w].lo95[k], b[w].hi95[k], b[w].lo68[k], b[w].hi68[k]].map(nan))),
        labels: [...MAGNETIC_BAND_LABELS],
        units: MAGNETIC_BAND_LABELS.map((l) => (l.startsWith("angle") ? "deg" : "Å⁻²")),
        metadata: out.metadata({ ...DEPTH_AXIS, magnetic: true, angleFrom: "guide field", ...(b.set ? { set: b.set } : {}), ...(b.stack ? { stack: b.stack } : {}), band }),
      },
    })),
    ...res.sld_bands.map((b, i) => ({
      part: "sld-band" as const,
      name: `${out.base} SLD band${sldTag(b, i, res.sld_bands.length > 1)}`,
      placement: out.placement,
      data: {
        time: b.z,
        values: b.z.map((_, k) => [nan(b.median[k]), nan(b.lo95[k]), nan(b.hi95[k]), nan(b.lo68[k]), nan(b.hi68[k])]),
        labels: [...SLD_BAND_LABELS],
        units: SLD_BAND_LABELS.map(() => "Å⁻²"),
        metadata: out.metadata({ ...DEPTH_AXIS, spin: b.spin, ...(b.stack ? { stack: b.stack } : {}), band }),
      },
    })),
  ];
}
