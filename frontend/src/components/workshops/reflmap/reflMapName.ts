// A saved reflectivity curve must not take the name of one already in the
// library: it gets what differs from that one (the sample, the map file, or a
// setting), or failing that a number. Pure.

import type { Dataset } from "../../../lib/types";
import { uniqueTemplateName } from "../../../lib/uniqueName";
import type { Form } from "./reflMapModel";

const LABELS: Partial<Record<keyof Form, string>> = {
  band: "band", background: "background", directBeam: "direct beam", gap: "gap", window: "window", minError: "smallest error",
  ridgeOffset: "beam position", maxOffset: "search range", profile: "beam profile", deadTime: "dead time", beamWidth: "beam",
  sampleLength: "sample length", divergence: "angle spread", resolution: "resolution", wavelength: "wavelength",
};
const SWITCHES: Partial<Record<keyof Form, string>> = {
  footprint: "footprint", applyOffset: "offset applied", followTrend: "following the trend", maskBeam: "direct beam masked",
};

const sampleOf = (meta: Record<string, unknown>): string => String(meta.sample_name ?? meta.sample ?? "").trim();

/** The settings of `form` that are not `other`'s, in words (two at most). */
function settingsApart(form: Form, other: Partial<Form>): string[] {
  const out: string[] = [];
  for (const [key, on] of Object.entries(SWITCHES) as [keyof Form, string][]) {
    if (other[key] !== undefined && other[key] !== form[key]) out.push(form[key] ? on : `not ${on}`);
  }
  for (const [key, label] of Object.entries(LABELS) as [keyof Form, string][]) {
    if (other[key] !== undefined && other[key] !== form[key]) out.push(`${label} ${String(form[key]) || "automatic"}`);
  }
  return out.slice(0, 2);
}

export function freeCurveName(name: string, source: string, form: Form, meta: Record<string, unknown>, datasets: readonly Dataset[]): string {
  const taken = new Set(datasets.map((d) => d.name));
  const twin = datasets.find((d) => d.name === name);
  if (!twin) return name;
  const old = (twin.data.metadata.refl_map ?? {}) as { map?: string; form?: Partial<Form> };
  const sample = sampleOf(meta);
  const apart =
    sample && sample !== sampleOf(twin.data.metadata) ? [sample]
    : old.map && old.map !== source ? [source]
    : settingsApart(form, old.form ?? {});
  return uniqueTemplateName(apart.length ? `${name}, ${apart.join(", ")}` : name, taken);
}
