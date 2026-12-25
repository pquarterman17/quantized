// `.dwk` read side of `Dataset.fitSpec` (lib/types.ts `FitSpec`), split out of
// lib/workspaceDatasetParse.ts so every recorded field has ONE reader.
//
// The 2026-10-01 round-trip audit found that the MAIN_PLAN #30 half of the
// recipe (`range`/`nPoints`/`fittedAt`/`recomputedAt`/`preprocessing`/`p0`/
// `lower`/`upper`/`fixed`/`uncertainty`) was WRITTEN by `fitSpecFrom` and the
// serializer but never read back. After a reopen the recalc graph
// (store/recalcFits.ts) refit from the model's registry defaults instead of the
// user's start values, bounds and fixed flags, and the Library's "recomputed"
// mark disappeared. lib/workspaceRoundTrip.test.ts pins the round trip.
//
// Additive and tolerant: every field is validated on its own and simply left
// absent when missing or malformed, so an older file (`{model}` only, or the
// audit-P1 #3 subset) reads exactly as it did before. `rowIds` is the exception:
// an explicitly present but invalid subset becomes an empty, fail-closed
// selection so corruption cannot silently widen a fit to the full dataset.

import type { FitSpec, FitWeighting, WeightMode } from "./types";

const WEIGHT_MODES: readonly WeightMode[] = ["yerr", "poisson", "manual", "direct"];

const isFinite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A finite-number list, or undefined when any entry is not one. */
function numbers(v: unknown): number[] | undefined {
  return Array.isArray(v) && v.every(isFinite) ? [...v] : undefined;
}

function nullableNumbers(v: unknown): (number | null)[] | undefined {
  return Array.isArray(v) && v.every((item) => item === null || isFinite(item)) ? [...v] : undefined;
}

/** A bound list: finite numbers, `null` where unbounded (the wire form). */
function bounds(v: unknown): (number | null)[] | undefined {
  return Array.isArray(v) && v.every((b) => b === null || isFinite(b)) ? [...v] : undefined;
}

function weighting(v: unknown): FitWeighting | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const w = v as Record<string, unknown>;
  // `none` is the default and is never stored, so it is not accepted here.
  if (!WEIGHT_MODES.includes(w.mode as WeightMode)) return undefined;
  const out: FitWeighting = { mode: w.mode as WeightMode };
  if (Number.isInteger(w.errKey) && (w.errKey as number) >= 0) out.errKey = w.errKey as number;
  if (w.scaleErrors === false) out.scaleErrors = false;
  return out;
}

/** The chosen range of a saved fit (`FitSpec.fitRange`), or undefined when absent or unreadable. */
export function parseFitRange(v: unknown): FitSpec["fitRange"] | undefined {
  const o = (v ?? {}) as { x?: unknown; rows?: unknown };
  const x = numbers(o.x);
  const rows = numbers(o.rows);
  const out: NonNullable<FitSpec["fitRange"]> = {};
  if (x?.length === 2) out.x = [x[0], x[1]];
  if (rows?.length === 2 && rows.every(Number.isInteger)) out.rows = [rows[0], rows[1]];
  const ids = numbers((o as { rowIds?: unknown }).rowIds);
  if (ids && ids.length > 0 && ids.length <= 1_000_000 && ids.every((r) => Number.isInteger(r) && r >= 0)) out.rowIds = [...new Set(ids)].sort((a, b) => a - b);
  return out.x || out.rows || out.rowIds ? out : undefined;
}

/** Validate a persisted fit recipe; undefined when it names no model. */
export function parseFitSpec(v: unknown): FitSpec | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const fs = v as Record<string, unknown>;
  if (typeof fs.model !== "string") return undefined;
  const spec: FitSpec = { model: fs.model };
  // Audit P1 #3 provenance: the channels that were fit, and the weighting.
  if (fs.xKey === null || Number.isInteger(fs.xKey)) spec.xKey = fs.xKey as number | null;
  if (Number.isInteger(fs.yKey) && (fs.yKey as number) >= 0) spec.yKey = fs.yKey as number;
  const weight = weighting(fs.weight);
  if (weight) spec.weight = weight;
  const params = numbers(fs.params);
  if (params) spec.params = params;
  const errors = nullableNumbers(fs.errors);
  if (errors && (!params || errors.length === params.length)) spec.errors = errors;
  for (const field of ["R2", "RMSE", "AIC", "chiSqRed"] as const) {
    if (isFinite(fs[field])) spec[field] = fs[field];
  }
  if (Number.isInteger(fs.nFree) && (fs.nFree as number) >= 0) spec.nFree = fs.nFree as number;
  if (typeof fs.exitFlag === "number") spec.exitFlag = fs.exitFlag;
  // MAIN_PLAN #30: the rest of the reproducible recipe.
  const range = numbers(fs.range);
  if (range && range.length === 2 && range[0] <= range[1]) spec.range = [range[0], range[1]];
  if (Object.hasOwn(fs, "rowIds")) {
    const rowIds = numbers(fs.rowIds);
    // An explicit but unreadable subset must remain explicit and fail closed;
    // dropping it would replay a saved subset over the whole worksheet.
    spec.rowIds = rowIds && rowIds.length <= 1_000_000 &&
      rowIds.every((row) => Number.isInteger(row) && row >= 0)
      ? [...new Set(rowIds)].sort((a, b) => a - b)
      : [];
  }
  const chosen = parseFitRange(fs.fitRange);
  if (chosen) spec.fitRange = chosen;
  if (Number.isInteger(fs.sourceRowCount) && (fs.sourceRowCount as number) >= 0) {
    spec.sourceRowCount = fs.sourceRowCount as number;
  }
  if (typeof fs.rowXFingerprint === "string" && /^x1:\d{1,7}:[0-9a-f]{16}$/.test(fs.rowXFingerprint)) {
    spec.rowXFingerprint = fs.rowXFingerprint;
  }
  if (typeof fs.rowIdentityFingerprint === "string" && /^r1:\d{1,7}:[0-9a-f]{16}$/.test(fs.rowIdentityFingerprint)) {
    spec.rowIdentityFingerprint = fs.rowIdentityFingerprint;
  }
  if (Number.isInteger(fs.nPoints) && (fs.nPoints as number) >= 0) spec.nPoints = fs.nPoints as number;
  if (typeof fs.fittedAt === "string" && fs.fittedAt) spec.fittedAt = fs.fittedAt;
  if (typeof fs.recomputedAt === "string" && fs.recomputedAt) spec.recomputedAt = fs.recomputedAt;
  if (Array.isArray(fs.preprocessing) && fs.preprocessing.every((s) => typeof s === "string")) {
    spec.preprocessing = [...(fs.preprocessing as string[])];
  }
  const p0 = numbers(fs.p0);
  if (p0) spec.p0 = p0;
  // Which starts the data chose (lib/fitAutoStart.ts): indices into `p0`, else absent, so a Recalculate keeps the recorded start.
  const auto = numbers(fs.autoStart);
  if (p0 && auto?.length && auto.every((i) => Number.isInteger(i) && i >= 0 && i < p0.length)) spec.autoStart = [...new Set(auto)].sort((a, b) => a - b);
  if (fs.recalc === "auto" || fs.recalc === "manual" || fs.recalc === "off") spec.recalc = fs.recalc;
  const lower = bounds(fs.lower);
  if (lower) spec.lower = lower;
  const upper = bounds(fs.upper);
  if (upper) spec.upper = upper;
  if (Array.isArray(fs.fixed) && fs.fixed.every((f) => typeof f === "boolean")) {
    spec.fixed = [...(fs.fixed as boolean[])];
  }
  if (Array.isArray(fs.constraints) && fs.constraints.every((c) => typeof c === "string")) {
    spec.constraints = [...(fs.constraints as string[])];
  }
  if (fs.uncertainty === "covariance" || fs.uncertainty === "none") spec.uncertainty = fs.uncertainty;
  // Absent (or anything else) = a pre-2026-11 result: legacy statistics.
  if (fs.statsVersion === 2) spec.statsVersion = 2;
  return spec;
}
