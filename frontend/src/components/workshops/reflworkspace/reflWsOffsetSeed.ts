// Reflectometry workspace: the angle offset of a detector-map curve. The map window removes the offset it finds, but
// that is one shift shared by every point, so it is not in dR; the file states its error
// (`theta_offset_uncertainty_deg`, deg) and the fit starts with the offset free around 0 within it, so the SLD error
// includes it. Pure: no React, no store.
//
// As for the scale (reflWsScaleSeed.ts), only an offset nobody has touched is ever written here: `globals.offsetSource`
// is "default" (none yet) or "estimate" (this seed). Typing, fixing or fitting it removes the source for good.

import type { Dataset } from "../../../lib/types";
import type { WsModel } from "./reflWsTypes";

export const OFFSET_FROM_MAP_NOTE = "Free within the map's error.";

/** The bounds are this many stated errors, and at least `LEAST` degrees: a limit the fit should not meet. */
const ERRORS = 5;
const LEAST = 0.001;

/** The offset error (deg) a file states: a finite positive number, else null. */
function fileOffsetError(ds: Dataset): number | null {
  const v = ds.data.metadata?.theta_offset_uncertainty_deg;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

/** The model with its untouched angle offset put to what the bound files say (the same model when nothing changes). */
export function reconcileOffset(model: WsModel, datasets: readonly Dataset[]): WsModel {
  const g = model.globals;
  if (!g.offsetSource || model.constraints.some((c) => c.target === "theta_offset")) return model;
  if (g.offsetSource === "default" && g.thetaOffset !== undefined) return model;
  const files = model.data.map((d) => datasets.find((x) => x.id === d.channel.datasetId));
  if (files.some((f) => f?.pending)) return model;
  const errors = files.map((f) => (f ? fileOffsetError(f) : null)).filter((v): v is number => v !== null);
  if (errors.length === 0) {
    if (g.offsetSource === "default") return model;
    const { thetaOffset: _gone, ...rest } = g;
    return { ...model, globals: { ...rest, offsetSource: "default" } };
  }
  const bound = Math.max(ERRORS * Math.max(...errors), LEAST);
  if (g.offsetSource === "estimate" && g.thetaOffset?.max === bound) return model;
  return { ...model, globals: { ...g, thetaOffset: { value: 0, vary: true, min: -bound, max: bound }, offsetSource: "estimate" } };
}

/** The short note beside the angle offset while it is the file's, else null. */
export function offsetFromMap(model: WsModel | null): string | null {
  return model?.globals.offsetSource === "estimate" ? OFFSET_FROM_MAP_NOTE : null;
}
