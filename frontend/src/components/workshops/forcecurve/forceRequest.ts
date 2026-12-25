// The panel's settings as an /api/force-curve request, and the checks that run
// before it is sent (pure). A field left blank is "work it out and say how";
// a field that is not a number is refused with the reason, never sent as NaN.

import type { ForceBody } from "../../../lib/api/forceCurve";
import { parseField } from "../analysisextras/columnPicks";
import type { ForceLayout } from "./forceGuess";

export type ValueSource = "file" | "typed";

/** A calibration number: what the user typed, or what the file header said (kept so the source is stated). */
export interface Calibration {
  text: string;
  source: ValueSource;
  /** Where a file value came from, for the sentence that states it. */
  from: string;
}

export interface ForceSettings {
  layout: ForceLayout;
  singleRole: "approach" | "retract";
  turnRow: string;
  zUnit: string;
  deflUnit: string;
  spring: Calibration;
  sens: Calibration;
  sensFromContact: boolean;
  zDirection: "auto" | "toward" | "away";
  baseline: "auto" | "window" | "off";
  baselineWave: "auto" | "off";
  baseFrom: string;
  baseTo: string;
  contact: "crossing" | "line" | "typed" | "fit";
  contactZ: string;
  model: "none" | "hertz" | "dmt" | "sneddon";
  radius: string;
  angle: string;
  poisson: string;
  maxIndent: string;
}

export const DEFAULT_SETTINGS: ForceSettings = {
  layout: "trace", singleRole: "approach", turnRow: "", zUnit: "nm", deflUnit: "V",
  spring: { text: "", source: "typed", from: "" }, sens: { text: "", source: "typed", from: "" },
  sensFromContact: false, zDirection: "auto", baseline: "auto", baselineWave: "auto", baseFrom: "", baseTo: "",
  contact: "crossing", contactZ: "", model: "none", radius: "", angle: "", poisson: "", maxIndent: "",
};

const num = (text: string, what: string): number | null | string => {
  const v = parseField(text);
  if (v === null) return null;
  return Number.isFinite(v) ? v : `${what} is not a number.`;
};

/** The request, or the sentence that says why the settings cannot run yet. */
export function forceBody(
  s: ForceSettings,
  z: number[],
  y: number[],
  yRetract: number[] | null,
  zRetract: number[] | null = null,
): ForceBody | string {
  const fields = {
    k: num(s.spring.text, "The spring constant"), sens: num(s.sens.text, "The sensitivity"),
    turn: num(s.turnRow, "The turn row"), from: num(s.baseFrom, "The baseline start"), to: num(s.baseTo, "The baseline end"),
    cz: num(s.contactZ, "The contact point"), r: num(s.radius, "The tip radius"), a: num(s.angle, "The half-angle"),
    nu: num(s.poisson, "Poisson's ratio"), mi: num(s.maxIndent, "The deepest indentation"),
  };
  for (const v of Object.values(fields)) if (typeof v === "string") return v;
  const f = fields as Record<keyof typeof fields, number | null>;
  if (f.k !== null && !(f.k > 0)) return "The spring constant must be above zero.";
  if (f.sens !== null && !(f.sens > 0)) return "The sensitivity must be above zero.";
  if (s.baseline === "window" && (f.from === null || f.to === null)) return "Give both ends of the baseline range (Z).";
  if (s.contact === "typed" && f.cz === null) return "Give the contact point (Z).";
  if (s.layout === "columns" && yRetract === null) return "Pick the retract column.";
  const body: ForceBody = {
    z, y, layout: s.layout, single_role: s.singleRole, z_unit: s.zUnit, defl_unit: s.deflUnit,
    spring_source: s.spring.source === "file" ? s.spring.from : "typed",
    sensitivity_source: s.sens.source === "file" ? s.sens.from : "typed",
    sensitivity_from_contact: s.sensFromContact, z_direction: s.zDirection, baseline: s.baseline,
    baseline_wave: s.baselineWave,
    contact: s.contact, model: s.model,
  };
  if (yRetract && s.layout === "columns") {
    body.y_retract = yRetract;
    if (zRetract) body.z_retract = zRetract;
  }
  if (f.k !== null) body.spring_constant = f.k;
  if (f.sens !== null && !s.sensFromContact) body.sensitivity = f.sens;
  if (f.turn !== null && s.layout === "trace") body.turn_row = Math.round(f.turn);
  if (s.baseline === "window" && f.from !== null && f.to !== null) body.baseline_window = [f.from, f.to];
  if (s.contact === "typed" && f.cz !== null) body.contact_z = f.cz;
  if (s.model !== "none") {
    if (f.r !== null) body.tip_radius_nm = f.r;
    if (f.a !== null) body.half_angle_deg = f.a;
    if (f.nu !== null) body.poisson = f.nu;
    if (f.mi !== null) body.fit_max_indent_nm = f.mi;
  }
  return body;
}
