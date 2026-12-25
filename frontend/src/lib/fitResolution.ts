// A small-angle model fitted by Curve Fit is smeared by the instrument resolution when the data have one bound: the
// symmetric X uncertainty column (the Qdev of a SANS file, drawn as X error bars; the dQl of USANS, the slit length).
// Gaussian pinhole by default; slit when the column is named as the slit length. Nothing bound: nothing smeared, and the
// result says so. The values go to the fit route with the x and y they belong to (the same kept rows).

import { figureSeedErrorBindings } from "./errorRoles";
import { guessQUnit } from "./qUnit";
import { analysisData } from "./rowstate";
import type { Dataset } from "./types";

/** The request fields of a smeared fit (`resolution`: one value per fitted point). */
export interface FitResolution {
  resolution: number[];
  resolution_kind: "pinhole" | "slit";
  resolution_name: string;
}

const SLIT = /^\s*dQl\b|slit/i;

/** True for the registry's small-angle models (category SANS, names "SANS sphere" ...). */
export const isSansModel = (name: string | undefined): boolean => /^SANS /.test(name ?? "");

/** Why a fit of `models` against channel `xKey` (null / undefined: the worksheet's X) of `ds` must not run, or null. The
 *  small-angle models take Q in 1/Å and Curve Fit converts nothing (neither Q nor a bound dQ), so Q in 1/nm is refused. */
export function sansQRefusal(ds: Dataset, models: string | readonly string[], xKey: number | null | undefined): string | null {
  const model = (typeof models === "string" ? [models] : models).find(isSansModel);
  if (!model) return null;
  const meta = ds.data.metadata ?? {};
  const unit = xKey == null ? String(meta["x_column_unit"] ?? "") : ds.data.units[xKey] ?? "";
  const label = xKey == null ? String(meta["x_column_name"] ?? "") : ds.data.labels[xKey] ?? "";
  if (guessQUnit(unit, label) !== "1/nm") return null;
  return `${model} needs Q in 1/Å, but the X of "${ds.name}" is in 1/nm and Curve Fit does not convert it (or its dQ). Fit it in the Small-angle scattering window, which does.`;
}

/** `keep`: positions in the worksheet's analysis view (what `dyForFit` indexes) of the points the fit used. */
function fromColumn(ds: Dataset, channel: number, name: string, kind: "pinhole" | "slit", keep: readonly number[]): FitResolution | null {
  const rows = analysisData(ds)?.values;
  if (!rows) return null;
  const values = keep.map((position) => rows[position]?.[channel]);
  if (values.length === 0 || !values.every((v): v is number => typeof v === "number" && Number.isFinite(v))) return null;
  return { resolution: values.map(Math.abs), resolution_kind: kind, resolution_name: name };
}

/** The X uncertainty column bound to `ds` (or a column named dQl) as a resolution over the analysis-view positions `keep` the fit read, or null:
 *  not a small-angle model, no X uncertainty bound, or a gap in it (a fit never smears by a partly missing column). */
export function fitResolution(ds: Dataset, category: string | undefined, keep: readonly number[]): FitResolution | null {
  if (category !== "SANS") return null;
  const bound = figureSeedErrorBindings(ds).find((b) => b.axis === "x" && b.side === "both");
  // A column named dQl is the slit length by its name, as the Small-angle window picks it, bound or not (USANS files).
  const channel = bound ? bound.channel : ds.data.labels.findIndex((l) => /^\s*dQl\s*$/i.test(l));
  if (channel < 0) return null;
  const name = ds.data.labels[channel] ?? "";
  return fromColumn(ds, channel, name, SLIT.test(name) ? "slit" : "pinhole", keep);
}

/** A saved fit that was smeared, replayed: the column it recorded, read again. Throws when it is gone (a replay never
 *  quietly becomes an unsmeared fit) or when a small-angle model would get Q in 1/nm; `{}` for a fit that was not smeared. */
export function replayResolution(ds: Dataset, spec: { model: string; xKey?: number | null; smearing?: { kind: "pinhole" | "slit"; column: string } }, keep: readonly number[]): Partial<FitResolution> {
  const refused = sansQRefusal(ds, spec.model, spec.xKey);
  if (refused) throw new Error(refused);
  const was = spec.smearing;
  if (!was) return {};
  const channel = ds.data.labels.indexOf(was.column);
  const got = channel < 0 ? null : fromColumn(ds, channel, was.column, was.kind, keep);
  if (!got) throw new Error(`the saved ${spec.model} fit was smeared by ${was.column}, which is missing or has gaps in the fitted rows; it was not refitted unsmeared`);
  return got;
}

/** One plain sentence on what a small-angle result was smeared by (`smearing` / `smearedBy` of the fit response). */
export function smearingSentence(smearing: unknown, by: unknown): string | null {
  const name = typeof by === "string" && by ? by : null;
  if (smearing === "pinhole") return `Smeared by ${name ?? "the X uncertainty"}: the model is averaged over the Gaussian resolution of each point.`;
  if (smearing === "slit") return `Smeared by ${name ?? "the slit length"}: the model is averaged over the slit length.`;
  if (smearing === "none") return "Not smeared: no X uncertainty (dQ) is bound to the data, so the model is compared with the data as if the instrument were perfect.";
  return null;
}
