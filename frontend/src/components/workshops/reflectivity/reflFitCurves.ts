// Reflectivity fit — the fitted CURVES (P2.2 slice 3 follow-up). Pure: no
// React, no store. A fit's per-channel model curves and SLD profiles are
// stored with its record (reflFitRecord.ts `SavedCurves`), so a saved fit can
// overlay its model on the data and "Add fit curves" without re-running. This
// module decimates them for storage, turns live or saved curves into library
// datasets (named, placed and provenanced for the fit), and aligns a saved
// channel-0 curve back onto the dataset's rows for the overlay.
//
// Stored numbers go through the record's BUG-017 sentinel codec
// (`encodeRecord`), so NaN/±Infinity survive a .dwk round trip; a model point
// the fit did not report stays null.

import type { ReflFitResult } from "../../../lib/api/reflectivity";
import { MAG_UNIT_LABEL, showMagSld, type MagUnit } from "../../../lib/reflMagUnit";
import { useReflWsView } from "../../../store/reflWsView";
import { droppedRows } from "../../../lib/rowstate";
import type { DataStruct, Dataset, FitOverlay } from "../../../lib/types";
import { alignToRows, buildChannel } from "./reflFitData";
import { DEPTH_AXIS, Q_AXIS, sldTag } from "./reflAxisMeta";
import { fitInputsRecord } from "./reflFitInputs";
import {
  channelDigest,
  recordDatasetIds,
  type ReflFitRecord,
  type SavedChannelCurve,
  type SavedCurves,
  type SavedMagneticProfile,
  type SavedSldProfile,
} from "./reflFitRecord";
import { channelResiduals, RESIDUAL_MEANING, residualUnit } from "./reflFitResiduals";
import { resolveBinding } from "./reflFitRestore";
import { offsetExport } from "../reflworkspace/reflWsExport";

/** At most this many points per stored curve. Reflectometry scans are a few
 *  hundred points; this bounds a record (4 channels + SLD) for a .dwk and for
 *  autosave's browser storage. Longer curves are thinned evenly, keeping both
 *  ends, and the record says so (`total`). */
export const MAX_CURVE_POINTS = 2000;

/** Evenly spaced indices into `n` points, `max` of them including both ends;
 *  null when all `n` fit. */
export function decimateIndices(n: number, max = MAX_CURVE_POINTS): number[] | null {
  if (n <= max) return null;
  return Array.from({ length: max }, (_, i) => Math.round((i * (n - 1)) / (max - 1)));
}

function pick<T>(xs: readonly T[], idx: number[] | null): T[] {
  return idx ? idx.map((i) => xs[i]) : [...xs];
}

/** The fit response's curves in their stored form, decimated if needed. */
export function savedCurves(res: Pick<ReflFitResult, "curves" | "sld_profiles"> & { magnetic_profiles?: ReflFitResult["magnetic_profiles"] }, max = MAX_CURVE_POINTS, keepSet = false): SavedCurves {
  return {
    // The server draws every profile from the substrate surface, so a new record says so (lib/reflDepth.ts).
    frame: "substrate",
    channels: res.curves.map((c): SavedChannelCurve => {
      const idx = decimateIndices(c.q.length, max);
      const out: SavedChannelCurve = { label: c.label, spin: c.spin, q: pick(c.q, idx), r: pick(c.r, idx), model: pick(c.model, idx), total: c.q.length };
      if (keepSet && c.set) out.set = c.set;
      if (c.residual.length === c.q.length) out.residual = pick(c.residual, idx);
      if (c.dr && c.dr.length === c.q.length) out.dr = pick(c.dr, idx);
      return out;
    }),
    sld: res.sld_profiles.map((p): SavedSldProfile => {
      const idx = decimateIndices(p.z.length, max);
      return { spin: p.spin, ...(p.stack ? { stack: p.stack } : {}), ...(keepSet && p.set ? { set: p.set } : {}), z: pick(p.z, idx), sld: pick(p.sld, idx), total: p.z.length };
    }),
    ...(res.magnetic_profiles?.length
      ? {
          magnetic: res.magnetic_profiles.map((m): SavedMagneticProfile => {
            const idx = decimateIndices(m.z.length, max);
            return { ...(keepSet && m.set ? { set: m.set } : {}), ...(m.stack ? { stack: m.stack } : {}), z: pick(m.z, idx), nuclear: pick(m.nuclear, idx), magnetic: pick(m.magnetic, idx), angle: pick(m.angle, idx), total: m.z.length };
          }),
        }
      : {}),
  };
}

/** Is any stored curve thinned? A human-readable note, or null. */
export function decimationNote(curves: SavedCurves): string | null {
  const thinned = [...curves.channels, ...curves.sld].filter((c) => c.total > ("q" in c ? c.q.length : c.z.length));
  if (!thinned.length) return null;
  const c = thinned[0];
  const kept = "q" in c ? c.q.length : c.z.length;
  return `stored curves are thinned to ${kept} of ${c.total} points${thinned.length > 1 ? ` (${thinned.length} curves)` : ""}`;
}

// ── fit-curve datasets ───────────────────────────────────────────────────────

/** Are the fit-curve datasets made earlier (`ids`) all still in the library?
 *  False for none made yet: a deleted one must be made again, never reused. */
export function presentIds(ids: readonly string[], datasets: readonly Dataset[]): boolean {
  return ids.length > 0 && ids.every((id) => datasets.some((d) => d.id === id));
}

/** The durable twin of `presentIds`: the datasets an earlier "Add" made for
 *  this fit (`recordId`) and, for bands, this run (`ranAt`), found by the
 *  provenance they carry (`metadata.reflFit.fitId`, `metadata.band.ranAt`), so
 *  the duplicate guard survives a reload and a re-opened panel. Null unless ALL
 *  `expected` of them are still in the library (a deleted one is made again). */
export function existingFitDatasetIds(recordId: string, datasets: readonly Dataset[], expected: number, ranAt?: string): string[] | null {
  const found = datasets.filter((d) => {
    const m = d.data.metadata as { source?: unknown; reflFit?: { fitId?: unknown }; band?: { ranAt?: unknown } } | undefined;
    return m?.source === "reflectivity-fit" && m.reflFit?.fitId === recordId && (ranAt === undefined ? m.band === undefined : m.band?.ranAt === ranAt);
  });
  return expected > 0 && found.length === expected ? found.map((d) => d.id) : null;
}

/** Name, placement and provenance for the datasets "Add fit curves" makes
 *  from `record`: named for the fit ("<source> — refl fit #n model"), placed
 *  in the source's workbook/folder, and pointing back at the source datasets
 *  and the record id in `metadata.reflFit` (the Freeze Copy precedent). */
export function curveDatasetFor(record: ReflFitRecord, datasets: readonly Dataset[]) {
  const first = record.request.channels[0];
  const host = datasets.find((d) => d.id === first.datasetId);
  const ids = recordDatasetIds(record);
  const base = `${host?.name ?? first.datasetName} — refl fit #${record.seq}`;
  const provenance = {
    fitId: record.id,
    seq: record.seq,
    fittedAt: record.fittedAt,
    sourceIds: ids,
    sourceNames: ids.map((id) => datasets.find((d) => d.id === id)?.name ?? record.request.channels.find((c) => c.datasetId === id)?.datasetName ?? ""),
  };
  const placement = {
    ...(host?.workbookId ? { workbookId: host.workbookId } : {}),
    ...(host?.folderId ? { folderId: host.folderId } : {}),
  };
  return {
    base,
    placement,
    // C9: the sources, channels, rows and X range the fit read (reflFitInputs.ts); absent when
    // unknowable. Built here, not above: callers that only want `base` do not rebuild every channel.
    metadata: (extra: Record<string, unknown>): DataStruct["metadata"] => {
      const inputs = fitInputsRecord(record, datasets);
      return {
        source: "reflectivity-fit",
        reflFit: provenance,
        weighting: record.result.weighting,
        radiation: record.model.radiation,
        // A superlattice's curves say how many repeats of which rows made them.
        ...(record.request.repeats?.length ? { repeats: record.request.repeats.map((r) => ({ ...r })) } : {}),
        ...(inputs !== undefined ? { inputs } : {}),
        ...extra,
      };
    },
  };
}

/** Curves as either a live response or a saved record carries them. */
export interface CurvesLike {
  channels: {
    label: string;
    spin: "+" | "-" | "+-" | "-+" | null;
    /** The sample the curve was fitted against; absent on a fit of one sample. */
    set?: string | null;
    q: number[];
    r: number[];
    model: (number | null)[];
    /** Absent on a record saved before residuals were stored. */
    residual?: (number | null)[];
    /** The measured R's uncertainty on the same points; null or absent without dR. */
    dr?: (number | null)[] | null;
    total?: number;
  }[];
  sld: { spin: "+" | "-" | "+-" | "-+" | null; stack?: string; set?: string | null; z: number[]; sld: (number | null)[]; total?: number }[];
  /** Tilted or spin-flip fits: the nuclear SLD, magnetic SLD and angle (degrees) against depth, per sample. */
  magnetic?: { set?: string | null; stack?: string; z: number[]; nuclear: (number | null)[]; magnetic: (number | null)[]; angle: (number | null)[]; total?: number }[];
}

export function liveCurves(res: Pick<ReflFitResult, "curves" | "sld_profiles"> & { magnetic_profiles?: ReflFitResult["magnetic_profiles"] }): CurvesLike {
  return { channels: res.curves, sld: res.sld_profiles, ...(res.magnetic_profiles?.length ? { magnetic: res.magnetic_profiles } : {}) };
}

/** A channel's spin as a name: "++", "--", "+-", "-+" (a one-sign spin is a ++ or -- channel). */
export const spinName = (spin: string | null): string | null => (spin && spin.length === 1 ? spin.repeat(2) : spin);
const hasFlip = (curves: CurvesLike): boolean => curves.channels.some((c) => c.spin === "+-" || c.spin === "-+");

/** One SLD figure/dataset: a profile, or the stacks of a mixture that share a depth axis (one per spin). */
export interface SldGroup {
  spin: "+" | "-" | "+-" | "-+" | null;
  z: number[];
  /** One column per profile: "SLD", or the stack's name with its share of the area. */
  cols: { label: string; sld: (number | null)[] }[];
  stacked: boolean;
  /** The group's profile as `sldTag` names it, for a single profile. */
  tag: string;
  total?: number;
}

/** The SLD profiles grouped for drawing and export: the two stacks of a mixture go on one depth axis. */
export function sldGroups(sld: CurvesLike["sld"]): SldGroup[] {
  const out: SldGroup[] = [];
  // Several samples: a profile is named by its sample too, so S1 and S2 are told apart.
  const several = new Set(sld.map((p) => p.set ?? "S1")).size > 1;
  sld.forEach((p, i) => {
    const g = p.stack ? out.find((o) => o.stacked && o.spin === p.spin && o.z.length === p.z.length && o.z.every((v, k) => v === p.z[k])) : undefined;
    if (g && p.stack) g.cols.push({ label: p.stack, sld: p.sld });
    else out.push({ spin: p.spin, z: p.z, cols: [{ label: p.stack ?? "SLD", sld: p.sld }], stacked: p.stack != null, tag: several && !p.stack ? ` (${[p.spin, p.set ?? "S1"].filter(Boolean).join(", ")})` : sldTag(p, i, false), total: p.total });
  });
  return out;
}

export interface CurveDataset {
  name: string;
  /** Which part of the fit (or band run) this worksheet holds: the envelope's
   *  output `part` (reflFitOutputsCommit.ts). */
  part: "model" | "sld" | "offset" | "r-band" | "sld-band" | "magnetic-band";
  data: DataStruct;
  placement: { workbookId?: string; folderId?: string };
}

/** "(S2, stack 2 · 25.0 %)": which sample and which stack of a mixture a magnetic profile is; empty when there is only one. */
export function magneticTag(all: readonly { set?: string | null; stack?: string }[], m: { set?: string | null; stack?: string }, i: number): string {
  if (all.length <= 1) return "";
  const sets = new Set(all.map((x) => x.set ?? ""));
  return ` (${[sets.size > 1 ? (m.set ?? `sample ${i + 1}`) : "", m.stack ?? ""].filter(Boolean).join(", ")})`;
}

/** How many datasets "Add fit curves" makes for these curves (several data sets add one offset worksheet). */
export function expectedCurveDatasets(curves: CurvesLike): number {
  return curves.channels.length + sldGroups(curves.sld).length + (curves.magnetic?.length ?? 0) + (curves.channels.length > 1 ? 1 : 0);
}

/** The library datasets for a fit's curves: one "model" per channel (R and
 *  R fit on the fitted Q points, plus the residual when it is known —
 *  reflFitResiduals.ts) and one per SLD profile. `record` null (a live fit
 *  whose record could not be stored) names them generically. */
export function curveDatasets(
  curves: CurvesLike,
  record: ReflFitRecord | null,
  datasets: readonly Dataset[],
  fallback: { weighting: string; radiation: string },
  /** The unit the workspace shows a magnetic SLD in (store/reflWsView): the worksheet's magnetic column is in it and says so. */
  magUnit: MagUnit = useReflWsView.getState().magUnit,
): CurveDataset[] {
  const out = record ? curveDatasetFor(record, datasets) : null;
  const base = out?.base ?? "Reflectivity fit";
  const placement = out?.placement ?? {};
  const meta = (extra: Record<string, unknown>): DataStruct["metadata"] =>
    out ? out.metadata(extra) : { source: "reflectivity-fit", ...fallback, ...extra };
  const thinned = (n: number, total: number | undefined) => (total && total > n ? { decimated: { kept: n, total } } : {});
  const many = curves.channels.length > 1;
  // A fit with a spin-flip channel names every channel by its two signs, so "+" is not read against "+-".
  const tag = (spin: string | null): string | null => (hasFlip(curves) ? spinName(spin) : spin);
  const weighting = record?.result.weighting ?? (fallback.weighting === "log" ? "log" : "dr");
  return [
    ...curves.channels.map((c, i) => {
      // A third column when the fit's residuals are known (reflFitResiduals.ts).
      const res = channelResiduals(c, weighting);
      const dr = c.dr && c.dr.length === c.q.length ? c.dr : null;
      return {
        part: "model" as const,
        name: `${base} model${many ? ` (${tag(c.spin) ?? `channel ${i + 1}`})` : ""}`,
        placement,
        data: {
          time: c.q,
          values: c.q.map((_, k) => [c.r[k], c.model[k] ?? Number.NaN, ...(res ? [res[k] ?? Number.NaN] : []), ...(dr ? [dr[k] ?? Number.NaN] : [])]),
          // The uncertainty is the LAST column (reflFitFigure.ts reads it back as the data's error bars).
          labels: ["R", "R fit", ...(res ? ["residual"] : []), ...(dr ? ["dR"] : [])],
          units: ["", "", ...(res ? [residualUnit(weighting)] : []), ...(dr ? [""] : [])],
          metadata: meta({
            ...Q_AXIS,
            spin: c.spin,
            channel: i + 1,
            ...(res ? { residual: RESIDUAL_MEANING[weighting] } : {}),
            ...thinned(c.q.length, c.total),
          }),
        },
      };
    }),
    ...sldGroups(curves.sld).map((g) => ({
      part: "sld" as const,
      name: `${base} SLD${g.stacked ? (g.spin ? ` (${g.spin})` : "") : g.tag}`,
      placement,
      data: {
        time: g.z,
        values: g.z.map((_, k) => g.cols.map((c) => c.sld[k] ?? Number.NaN)),
        labels: g.cols.map((c) => c.label),
        units: g.cols.map(() => "Å⁻²"),
        metadata: meta({ ...DEPTH_AXIS, spin: g.spin, ...(g.stacked ? { stacks: g.cols.map((c) => c.label) } : {}), ...thinned(g.z.length, g.total) }),
      },
    })),
    ...(curves.magnetic ?? []).map((m, i) => ({
      part: "sld" as const,
      name: `${base} magnetic profile${magneticTag(curves.magnetic ?? [], m, i)}`,
      placement,
      data: {
        time: m.z,
        values: m.z.map((_, k) => [m.nuclear[k] ?? Number.NaN, (m.magnetic[k] == null ? null : magUnit === "sld" ? m.magnetic[k] : showMagSld(m.magnetic[k], magUnit)) ?? Number.NaN, m.angle[k] ?? Number.NaN]),
        labels: ["nuclear SLD", "magnetic SLD", "angle"],
        units: ["Å⁻²", magUnit === "sld" ? "Å⁻²" : MAG_UNIT_LABEL[magUnit], "deg"],
        metadata: meta({ ...DEPTH_AXIS, magnetic: true, angleFrom: "guide field", ...(m.stack ? { stack: m.stack } : {}), ...thinned(m.z.length, m.total) }),
      },
    })),
    ...offsetDatasets(curves, weighting, base, placement, meta),
  ];
}

/** Several data sets: ONE more worksheet with every set offset by decades, as the workspace draws them (reflWsExport.ts). */
function offsetDatasets(
  curves: CurvesLike,
  weighting: "dr" | "log",
  base: string,
  placement: CurveDataset["placement"],
  meta: (extra: Record<string, unknown>) => DataStruct["metadata"],
): CurveDataset[] {
  const off = offsetExport(curves, weighting);
  if (!off) return [];
  return [{ part: "offset", name: `${base} offset curves`, placement, data: { ...off.data, metadata: meta({ ...off.data.metadata }) } }];
}

// ── the saved overlay ────────────────────────────────────────────────────────

/** A saved fit's channel-1 model aligned onto its dataset's rows (the same
 *  overlay a live fit draws), or why it cannot be drawn. Drawn only while the
 *  channel would send exactly the points it sent then — against changed data
 *  the stored model belongs to different points. A thinned curve overlays
 *  only its stored points. */
export function savedOverlay(record: ReflFitRecord, datasets: readonly Dataset[]): FitOverlay | string {
  const curve = record.curves?.channels[0];
  if (!curve) return "fit curves were not stored with this fit — re-run it to plot them";
  const ch = record.request.channels[0];
  const ds = datasets.find((d) => d.id === ch.datasetId);
  const b = resolveBinding(ch, ds, 1);
  if (typeof b === "string") return b;
  const data = (ds as Dataset).data;
  const { settings, weighting } = record.request;
  let sent;
  try {
    sent = buildChannel(data, droppedRows(ds as Dataset), b, settings, weighting, ch.lambda, "");
  } catch {
    return `the data of "${(ds as Dataset).name}" changed since this fit — re-run it to overlay`;
  }
  // The same digest the "data changed" flag compares (reflFitRestore.ts).
  const same = ch.digest ? channelDigest(sent.channel) === ch.digest : sent.channel.q.length === curve.total;
  if (!same) return `the data of "${(ds as Dataset).name}" changed since this fit — re-run it to overlay`;
  // Q is the time column (buildChannel); R the channel's resolved rCol.
  return { datasetId: ch.datasetId, binding: { yKey: b.rCol, xKey: null }, y: alignToRows(curve, { q: sent.channel.q, rows: sent.rows }, data.time.length) };
}
