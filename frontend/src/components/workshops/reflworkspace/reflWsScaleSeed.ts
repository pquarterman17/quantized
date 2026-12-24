// Reflectometry workspace: the scale a fit starts from. refl1d writes the beam intensity it fitted in a data
// file's header ("# intensity:"), and its R column is the measured curve as it is (refl1d applies the intensity to
// the theory, never to the data), so the number is the right place to start. Pure: no React, no store.
//
// A curve that is not divided by the beam yet (counts, or counts per second: a raw scan, a joined scan) states none, but its unit
// says that 1 cannot be the scale: it starts at the level of its plateau, fitted. R in percent starts at 100.
//
// The model remembers where its scale came from (`globals.scaleSource`). Only a scale nobody has touched ("default"
// or "file") is ever written here; a typed, freed, constrained, fitted or restored scale carries no source and stays.

import { intensityUnit } from "../../../lib/intensityUnit";
import { measuredAnalysisData } from "../../../lib/measuredCut";
import type { Dataset } from "../../../lib/types";
import type { WsModel } from "./reflWsTypes";

/** What the bound data files say the scale should start at. */
export type ScaleSeed =
  | { kind: "wait" } // a file is still loading: its header is not known yet
  | { kind: "none" } // no file states one
  | { kind: "value"; value: number; estimate?: true } // estimate: read off the data, so the fit must vary it
  | { kind: "mixed" }; // they differ, or only some state one: the model has one shared scale

export const SCALE_MIXED_NOTE = "The data files do not all state the same intensity, so the scale is not set from them.";
export const SCALE_FROM_FILE_NOTE = "From the file.";
export const SCALE_ESTIMATED_NOTE = "Estimated from the data.";

/** The intensity a file states: a finite positive number, else null. */
export function fileIntensity(ds: Dataset): number | null {
  const v = ds.data.metadata?.intensity;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

/** The level of a curve below its critical edge: the mean of the points within 20 % of its highest one. null without a positive point. */
export function plateauLevel(ds: Dataset, rCol: number): number | null {
  const ys = (measuredAnalysisData(ds) ?? ds.data).values.map((r) => r[rCol]).filter((v) => Number.isFinite(v) && v > 0);
  const top = ys.reduce((a, v) => Math.max(a, v), 0);
  const near = ys.filter((v) => v >= 0.8 * top);
  return near.length ? near.reduce((a, v) => a + v, 0) / near.length : null;
}

/** Where the scale of one bound curve starts: what its file states, else what its unit says; null when neither does. */
function startOf(ds: Dataset, rCol: number): { value: number; estimate: boolean; stated: boolean } | null {
  const stated = fileIntensity(ds);
  if (stated !== null) return { value: stated, estimate: ds.data.metadata?.intensity_estimate === true, stated: true };
  const kind = intensityUnit(ds.data.units[rCol] ?? "").kind;
  if (kind === "percent") return { value: 100, estimate: false, stated: false };
  const level = kind === "counts" || kind === "rate" || kind === "ratePer" ? plateauLevel(ds, rCol) : null;
  return level === null ? null : { value: level, estimate: true, stated: false };
}

const same = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b));

export function scaleSeed(model: WsModel, datasets: readonly Dataset[]): ScaleSeed {
  const ids = [...new Set(model.data.map((d) => d.channel.datasetId))];
  const files = ids.map((id) => datasets.find((d) => d.id === id));
  if (files.some((f) => f?.pending)) return { kind: "wait" };
  const starts = files.map((f, i) => (f ? startOf(f, model.data.find((d) => d.channel.datasetId === ids[i])!.channel.rCol) : null));
  const known = starts.filter((v) => v !== null);
  // Levels read off the data never agree to the last digit: near enough is one beam, and the fit moves the scale anyway.
  if (known.length === starts.length && known.length > 0 && known.every((v) => v.estimate)) {
    const levels = known.map((v) => v.value);
    const mean = levels.reduce((a, v) => a + v, 0) / levels.length;
    return Math.max(...levels) <= 1.5 * Math.min(...levels) ? { kind: "value", value: mean, estimate: true } : { kind: "mixed" };
  }
  const stated = starts.map((v) => v?.value ?? null);
  const all = known.map((v) => v.value);
  if (all.length === 0) return { kind: "none" };
  // Exactly 1 is what refl1d writes for a cross section whose intensity was never fitted (the spin-flip files of a set whose
  // ++ and -- files carry the fitted one): it is not a second opinion about the beam, so a fitted value beside it is used. Beside a start that only a unit gives, 1 is.
  const fitted = known.every((v) => v.stated) ? all.filter((v) => v !== 1) : all;
  const some = fitted.length ? fitted : all;
  if (all.length < stated.length || !some.every((v) => same(v, some[0]))) return { kind: "mixed" };
  const estimate = known.some((v) => v.estimate);
  return estimate ? { kind: "value", value: some[0], estimate } : { kind: "value", value: some[0] };
}

/** True when a constraint sets the scale from an expression: then the number is not the user's to overwrite. */
const constrained = (m: WsModel): boolean => m.constraints.some((c) => c.target === "scale");

/** The model with its untouched scale put to what the bound files say (the same model when nothing changes). */
export function reconcileScale(model: WsModel, datasets: readonly Dataset[]): WsModel {
  const g = model.globals;
  if (!g.scaleSource || constrained(model)) return model;
  const seed = scaleSeed(model, datasets);
  if (seed.kind === "wait") return model;
  const [value, source] = seed.kind === "value" ? [seed.value, seed.estimate ? ("estimate" as const) : ("file" as const)] : [1, "default" as const];
  // Unchanged: leave it alone, including whether the user chose to fit it.
  if (g.scale.value === value && g.scaleSource === source) return model;
  // An estimate the user holds (Fit off) is the user's: points left out, or a curve that disagrees, do not move it.
  if (g.scaleSource === "estimate" && !g.scale.vary && (source === "estimate" || seed.kind === "mixed")) return model;
  // An estimate is only a start, so it begins fitted; the user may still fix it.
  const vary = source === "estimate" ? true : g.scaleSource === "estimate" ? false : g.scale.vary;
  return { ...model, globals: { ...g, scale: { ...g.scale, value, vary }, scaleSource: source } };
}

/** The short note beside the scale while the value is the data's, else null. */
export function scaleFromFile(model: WsModel | null): string | null {
  const source = model?.globals.scaleSource;
  if (!model || constrained(model) || (source !== "file" && source !== "estimate")) return null;
  return source === "estimate" ? SCALE_ESTIMATED_NOTE : SCALE_FROM_FILE_NOTE;
}

/** The sentence for the data notes when the files cannot set one shared scale, else null. */
export function scaleMixedNote(model: WsModel | null, datasets: readonly Dataset[]): string | null {
  return model && scaleSeed(model, datasets).kind === "mixed" ? SCALE_MIXED_NOTE : null;
}
