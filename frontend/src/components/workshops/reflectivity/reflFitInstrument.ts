// Reflectivity fit record: what a saved channel needs besides its points when its data set has an angle offset, a sample
// broadening, or a scale or background of its own. A record keeps the parameters by wire name (`S2.scale`, `theta_offset`) and,
// in its workspace model, the beam divergence; this reads them back, so a DREAM run built from a record names the same
// values the fit did. Pure.

import type { ReflFitChannel } from "../../../lib/api/reflectivity";
import type { ReflFitRecord } from "./reflFitRecord";

const FIELDS = ["scale", "background", "theta_offset", "sample_broadening"] as const;

/** The fields a rebuilt channel of record channel `i` takes on: the names of its data set's own values and its divergence. */
export function instrumentFields(record: ReflFitRecord, i: number): Partial<Pick<ReflFitChannel, "scale" | "background" | "theta_offset" | "sample_broadening" | "angular_divergence">> & { wavelength: boolean } {
  const sample = (record.request.channels[i] as { sample?: string } | undefined)?.sample ?? "S1";
  const has = (name: string): boolean => record.request.parameters.some((p) => p.name === name);
  const out: Partial<Record<(typeof FIELDS)[number], string>> = {};
  if (sample !== "S1") for (const f of FIELDS) if (has(`${sample}.${f}`)) out[f] = `${sample}.${f}`;
  const used = (f: "theta_offset" | "sample_broadening"): boolean => has(out[f] ?? f);
  const divergence = record.model.ws?.samples.find((s) => s.id === sample)?.divergence;
  return { ...out, ...(divergence !== undefined ? { angular_divergence: divergence } : {}), wavelength: used("theta_offset") || used("sample_broadening") };
}
