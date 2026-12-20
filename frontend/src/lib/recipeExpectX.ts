// What a saved recipe expects of a dataset's X column, and of its corrections
// (lib/recipeExpect.ts's helpers, kept here so that module stays small). Pure.
//
// A dataset's X is not one of its channels: it is `data.time`, named by
// `metadata.x_column_name` and united by `metadata.x_column_unit` (the same two
// keys the column list reads). A recipe's recorded steps read it implicitly (a
// fit's X, a correction's x offset or trim, a formula's `x`, a resample), so the
// recipe records its name and unit too and every apply/batch checks them.

import { compileFormula } from "./formula";
import type { PipelineStep } from "./pipelineStep";
import type { Dataset } from "./types";

export interface ExpectedX {
  name: string;
  unit: string;
}

/** A dataset's X column as the column list names it. */
export function xOf(d: Pick<Dataset, "data">): ExpectedX {
  const m = d.data.metadata ?? {};
  const name = String(m["x_column_name"] ?? "").trim() || String(m["x_column_long"] ?? "").trim() || "x";
  return { name, unit: String(m["x_column_unit"] ?? "").trim() };
}

/** Correction params that only touch X: every other one reads or edits the Y channels. */
const X_ONLY = new Set(["xOff", "xTrimMin", "xTrimMax", "xScale", "isNeutron"]);

const set = (v: unknown): boolean => v !== undefined && v !== null && v !== false && v !== 0 && !(Array.isArray(v) && v.length === 0) && v !== "";

/** Whether a correction step edits Y values (offset, scale, background, smoothing, normalisation, unit
 *  conversion ...): its numbers are in the units of the channels it ran on. */
export function correctionTouchesY(step: PipelineStep): boolean {
  const p = (step.params.params ?? {}) as Record<string, unknown>;
  return Object.entries(p).some(([k, v]) => !X_ONLY.has(k) && k !== "signalChannels" && set(v));
}

/** Whether a correction step reads X (offset, trim, scale, anchors, footprint, smoothing, detrend, derivative). */
export function correctionTouchesX(step: PipelineStep): boolean {
  const p = (step.params.params ?? {}) as Record<string, unknown>;
  return ["xOff", "xTrimMin", "xTrimMax", "xScale", "bgAnchors", "footprintW", "footprintL", "smoothEnabled", "detrendOrder", "derivativeMode", "bgPoly", "bgSlope"]
    .some((k) => set(p[k]));
}

/** The channels a correction is restricted to (`signalChannels`), as positions. */
export function correctionChannels(step: PipelineStep): number[] {
  const p = (step.params.params ?? {}) as { signalChannels?: unknown };
  return Array.isArray(p.signalChannels) ? p.signalChannels.filter((n): n is number => Number.isInteger(n) && (n as number) >= 0) : [];
}

const X_TRANSFORMS = new Set(["resample", "sigop", "signal", "spectrogram", "sims", "simscompare", "simsalign"]);

function formulaReadsX(expr: string): boolean {
  let found = false;
  try {
    compileFormula(expr, (name) => { if (name === "x") found = true; });
  } catch {
    return false;
  }
  return found;
}

/** Whether any step among `steps` (the recipe's input segment) reads the X column. */
export function stepsReadX(steps: readonly PipelineStep[]): boolean {
  return steps.some((s) => {
    if (s.kind === "fit") return true;
    if (s.kind === "correction") return correctionTouchesX(s);
    if (s.kind === "expression") return formulaReadsX(String(s.params.expr ?? ""));
    return s.kind === "transform" && X_TRANSFORMS.has(String(s.params.op));
  });
}
