// The durable record of a fit whose curve is NOT a registry model of the dataset's `fitSpec`: the ODE, convolution,
// piecewise and global fits (components/workshops/curvefit/useModelsFit, useGlobalFit).
//
// Their curve is saved with the figure as ROWS only (FitOverlay.dense and .name are never saved), so before this record a
// reopened project drew them as straight segments through the data x, unnamed, with no parameters anywhere. The record is
// an ordinary analysis result (lib/analysisResult.ts; producer ids are open, so an older release lists it as a generic
// result and keeps it): the fitted parameters as a table and scalars, and in `parameters.curve` the recipe that draws the
// SAME curve smooth again. It is never a second fit and never a replacement for `Dataset.fitSpec` (the recalc graph
// refits a spec on its own, which would silently replace a shared-parameter or ODE result with an ordinary fit).
//
// Exact provenance: the record carries a digest of the curve's own rows (`digest`). A reopened curve is named and redrawn
// from a record only when its rows hash to it, so a record of an earlier fit never describes a later one.

import type { AnalysisResult, AnalysisResultValue } from "./analysisResult";
import { analysisDataFingerprint } from "./analysisResultFreshness";
import type { Dataset } from "./types";

export type CurveRecipe =
  | { kind: "model"; model?: string; equation?: string; params: number[] }
  | { kind: "ode"; model: string; observe: string | null; params: number[] }
  | { kind: "convolution"; model: string; params: number[]; sigma: number | null; resCol: number | null }
  | { kind: "piecewise" };

export const FIT_CURVE_PRODUCER = { id: "fit-curve", label: "Model fit", version: 1 } as const;
/** The record of a Quick Fit curve. Quick Fit is a live preview: its record is never a listed result (lib/unlistedFitRecords.ts). */
export const QUICK_FIT_PRODUCER = { id: "quick-fit-curve", label: "Quick Fit curve", version: 1 } as const;
export const fitCurveResultId = (datasetId: string, yKey: number): string => `analysis-fit-curve-${datasetId}-${yKey}`;
/** A Quick Fit record has its own id, so it never replaces or hides the listed record of a fit the user ran on the same curve. */
export const quickFitResultId = (datasetId: string, yKey: number): string => `analysis-quick-fit-curve-${datasetId}-${yKey}`;

/** A short digest of a curve's row values (10 significant digits; gaps count): equal curves hash equal. */
export function curveDigest(y: readonly (number | null | undefined)[]): string {
  let h = 5381;
  for (const v of y) {
    const s = typeof v === "number" && Number.isFinite(v) ? Number(v.toPrecision(10)).toString() : "_";
    for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) | 0;
    h = (Math.imul(h, 33) ^ 44) | 0;
  }
  return (h >>> 0).toString(16);
}

export interface FitCurveRecordInput {
  dataset: Dataset;
  yKey: number;
  xKey: number | null;
  /** The legend / list label, e.g. "ODE first_order". */
  label: string;
  recipe: CurveRecipe;
  /** The fitted values the user reads: name, value, standard error. */
  parameters: { name: string; value: number | null; error?: number | null }[];
  /** The curve's own rows (the overlay `y`), for the digest. */
  rows: readonly (number | null)[];
  warnings?: string[];
  now?: string;
  /** Default `FIT_CURVE_PRODUCER`. */
  producer?: typeof FIT_CURVE_PRODUCER | typeof QUICK_FIT_PRODUCER;
}

export function fitCurveResult(i: FitCurveRecordInput): AnalysisResult {
  const scalars: Record<string, number | string | null> = {};
  for (const p of i.parameters) scalars[p.name] = p.value;
  const now = i.now ?? new Date().toISOString();
  return {
    version: 1,
    id: (i.producer === QUICK_FIT_PRODUCER ? quickFitResultId : fitCurveResultId)(i.dataset.id, i.yKey),
    name: `${i.label} · ${i.dataset.name}`,
    producer: i.producer ?? FIT_CURVE_PRODUCER,
    sources: [{ datasetId: i.dataset.id, role: "input" }],
    outputs: [],
    parameters: { label: i.label, yKey: i.yKey, xKey: i.xKey, digest: curveDigest(i.rows), curve: i.recipe as unknown as AnalysisResultValue },
    scalarValues: scalars,
    tables: [{
      title: "Fitted parameters",
      columns: ["Parameter", "Value", "Std. error"],
      rows: i.parameters.map((p) => [p.name, p.value, p.error ?? null]),
    }],
    plotBindings: [{ datasetId: i.dataset.id, channels: [i.yKey], xChannel: i.xKey }],
    warnings: i.warnings ?? [],
    createdAt: now,
    sourceFingerprint: analysisDataFingerprint(i.dataset),
  };
}

export interface ReadRecord { label: string; recipe: CurveRecipe; digest: string }

const nums = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((n) => typeof n === "number" && Number.isFinite(n));

/** The record of the curve on (`datasetId`, `yKey`), read defensively (a file can say anything), or null. */
export function readFitCurveRecord(results: readonly AnalysisResult[], datasetId: string, yKey: number, want?: string): ReadRecord | null {
  // A fit the user ran and a Quick Fit preview can both have a record for this curve: the one whose rows are the curve's wins.
  const mine = results.filter((x) => (x.id === fitCurveResultId(datasetId, yKey) && x.producer.id === FIT_CURVE_PRODUCER.id)
    || (x.id === quickFitResultId(datasetId, yKey) && x.producer.id === QUICK_FIT_PRODUCER.id));
  const r = mine.find((x) => want !== undefined && (x.parameters as { digest?: unknown } | undefined)?.digest === want) ?? mine[0];
  const p = r?.parameters as Record<string, unknown> | undefined;
  const c = p?.curve as Record<string, unknown> | undefined;
  if (!p || !c || typeof p.digest !== "string" || typeof p.label !== "string") return null;
  const label = p.label;
  const digest = p.digest;
  if (c.kind === "piecewise") return { label, digest, recipe: { kind: "piecewise" } };
  if (!nums(c.params)) return null;
  if (c.kind === "model" && (typeof c.model === "string" || typeof c.equation === "string")) {
    return { label, digest, recipe: { kind: "model", ...(typeof c.model === "string" ? { model: c.model } : { equation: c.equation as string }), params: c.params } };
  }
  if (c.kind === "ode" && typeof c.model === "string") {
    return { label, digest, recipe: { kind: "ode", model: c.model, observe: typeof c.observe === "string" ? c.observe : null, params: c.params } };
  }
  if (c.kind === "convolution" && typeof c.model === "string") {
    return {
      label, digest,
      recipe: {
        kind: "convolution", model: c.model, params: c.params,
        sigma: typeof c.sigma === "number" ? c.sigma : null, resCol: typeof c.resCol === "number" ? c.resCol : null,
      },
    };
  }
  return null;
}
