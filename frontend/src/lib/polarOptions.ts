// The polar plot's saved options (`PlotView.polar`) and the ONE geometry the canvas and the export both read.
// Absent or empty = the polar plot as it was drawn before the options existed: X in degrees growing counter-clockwise from
// 3 o'clock, a spoke every 45 degrees, the shared data range from the centre to the rim, radius labels along the top.
//
// LAZY: imported by the polar stage, its popup and the export builder only. `PlotView.polar` is stored as it was saved and
// VALIDATED HERE each time it is read (`readPolarOptions`): a wrong type, a value out of range or an unknown word is dropped
// to that field's default.
//
// `resolvePolar` turns the options and the data's own radial range into a `PolarGeometry`; the canvas draws it, and
// `polarWire` sends it to the renderer field by field, so the two cannot be told different things.

import { niceTicks } from "./niceTicks";

export interface PolarOptions {
  /** The angle grows clockwise; absent = counter-clockwise. */
  clockwise?: boolean;
  /** Where zero stands, in degrees counter-clockwise from 3 o'clock (0 right, 90 top, 180 left, 270 bottom, or any angle). */
  zero?: number;
  /** The angle between two spokes in degrees, 0 to 360 (0 excluded); absent = 45. */
  step?: number;
  /** The radius at the centre (may be negative); absent = the smallest value drawn. */
  rFrom?: number;
  /** The radius at the rim; absent = the largest value drawn. */
  rTo?: number;
  /** The distance between two rings; absent = round numbers. */
  rStep?: number;
  /** A logarithmic radius; needs a positive radius at the centre. */
  rLog?: boolean;
  /** Where the radius labels stand, in degrees counter-clockwise from 3 o'clock on the screen, or `"off"`; absent = 90 (top). */
  rLabelAt?: number | "off";
  /** The unit of the angle column; absent = degrees. A file with radians here is a version-11 file (v0.46.0 would read them as degrees). */
  unit?: "rad";
  /** The unit the spoke labels are written in; absent = degrees, `"rad"` = fractions of pi (`radianLabel`). */
  labelUnit?: "rad";
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** `raw` (a saved `PlotView.polar`, or anything) as options: every field that is not well-formed is dropped. */
export function readPolarOptions(raw: unknown): PolarOptions {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: PolarOptions = {};
  if (o.clockwise === true) out.clockwise = true;
  if (finite(o.zero) && o.zero >= 0 && o.zero < 360 && o.zero !== 0) out.zero = o.zero;
  if (finite(o.step) && o.step > 0 && o.step <= 360 && o.step !== 45) out.step = o.step;
  if (finite(o.rFrom)) out.rFrom = o.rFrom;
  if (finite(o.rTo) && (!finite(o.rFrom) || o.rTo > o.rFrom)) out.rTo = o.rTo;
  if (finite(o.rStep) && o.rStep > 0) out.rStep = o.rStep;
  if (o.rLog === true) out.rLog = true;
  if (o.rLabelAt === "off") out.rLabelAt = "off";
  else if (finite(o.rLabelAt) && o.rLabelAt >= 0 && o.rLabelAt < 360 && o.rLabelAt !== 90) out.rLabelAt = o.rLabelAt;
  if (o.unit === "rad") out.unit = "rad";
  if (o.labelUnit === "rad") out.labelUnit = "rad";
  return out;
}

export interface PolarGeometry {
  /** +1 counter-clockwise, -1 clockwise. */
  sign: 1 | -1;
  /** Screen angle of zero, degrees counter-clockwise from 3 o'clock. */
  zero: number;
  /** The spoke step in degrees. */
  stepDeg: number;
  rFrom: number;
  rTo: number;
  rLog: boolean;
  rTicks: number[];
  /** The screen angle of the radius labels; null = none. */
  labelAt: number | null;
  /** Degrees in one unit of the angle column: 1, or 180 / pi for radians. */
  toDeg: number;
  /** The spoke labels are written in radians. */
  radians: boolean;
}

/** The ticks of a radius axis: every `step` from the centre, the decades of a log axis, else round numbers. */
function radiusTicks(from: number, to: number, step: number | undefined, log: boolean): number[] {
  if (log) {
    const out: number[] = [];
    for (let k = Math.ceil(Math.log10(from)); 10 ** k <= to * (1 + 1e-9); k++) out.push(10 ** k);
    return out.length ? out : [from, to];
  }
  if (step === undefined) return niceTicks(from, to);
  const out: number[] = [];
  for (let i = 0; i <= 200; i++) {
    const t = Number((from + i * step).toPrecision(12));
    if (t > to + step * 1e-9) break;
    out.push(t);
  }
  return out;
}

/** The geometry for `options` over the data's own radial range `auto` ([min, max], `polarRadialRange`). A typed radius that
 *  cannot stand (a rim at or under the centre, a log axis from a centre that is not positive) is not applied. */
export function resolvePolar(options: unknown, auto: readonly [number, number]): PolarGeometry {
  const o = readPolarOptions(options);
  const from = o.rFrom ?? auto[0];
  let to = o.rTo ?? auto[1];
  if (!(to > from)) to = from + (auto[1] > auto[0] ? auto[1] - auto[0] : 1); // a rim at or under the centre cannot stand
  const log = o.rLog === true && from > 0;
  return {
    sign: o.clockwise ? -1 : 1,
    zero: o.zero ?? 0,
    stepDeg: o.step ?? 45,
    rFrom: from,
    rTo: to,
    rLog: log,
    rTicks: radiusTicks(from, to, o.rStep, log),
    labelAt: o.rLabelAt === "off" ? null : (o.rLabelAt ?? 90),
    toDeg: o.unit === "rad" ? 180 / Math.PI : 1,
    radians: o.labelUnit === "rad",
  };
}

/** The screen angle (degrees counter-clockwise from 3 o'clock) of an angle of the angle column (degrees, or radians when `g.toDeg` says so). */
export const screenAngle = (g: PolarGeometry, x: number): number => g.zero + g.sign * x * g.toDeg;

/** A value's place on the radius, 0 at the centre and 1 at the rim, clamped; null where a log axis has no place for it. */
export function radiusPlace(g: PolarGeometry, v: number): number | null {
  if (!Number.isFinite(v)) return null;
  if (g.rLog) {
    if (v <= 0) return null;
    const t = (Math.log10(v) - Math.log10(g.rFrom)) / (Math.log10(g.rTo) - Math.log10(g.rFrom));
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }
  if (g.rTo <= g.rFrom) return 0;
  const t = (v - g.rFrom) / (g.rTo - g.rFrom);
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** An angle of `deg` degrees as a fraction of pi: 0, pi/6, pi/4, pi/3, pi/2, 2pi/3 ... The first denominator 1 to 12 that
 *  names it exactly; an angle no such fraction names is written in radians to 3 significant digits (0.0175). The backend's
 *  `figure_polar.radian_label` is the same rule; `tests/fixtures/wire/polar_options.json` pins both. */
export function radianLabel(deg: number): string {
  for (let q = 1; q <= 12; q++) {
    const p = (deg * q) / 180;
    if (Math.abs(p - Math.round(p)) > 1e-9) continue;
    const n = Math.round(p);
    if (n === 0) return "0";
    return `${n === 1 ? "" : n}π${q === 1 ? "" : `/${q}`}`;
  }
  return String(Number(((deg * Math.PI) / 180).toPrecision(3)));
}

/** The text at a spoke: the angle that stands there, in degrees or (`radians`) as a fraction of pi. */
export const angleLabel = (deg: number, radians = false): string => (radians ? radianLabel(deg) : `${deg}°`);

/** The caption under the circle. */
export const polarCaption = (radians = false): string => `angle (${radians ? "rad" : "°"})  ·  radius = value`;

/** The renderer's own fields for the options (`PolarFigureSpec`): only what differs from the canvas' default is sent, so an
 *  untouched polar plot posts the body it always did. */
export function polarWire(g: PolarGeometry): Record<string, unknown> {
  const w: Record<string, unknown> = {};
  if (g.sign === -1) w.theta_direction = "cw";
  if (g.zero !== 0) w.theta_zero_deg = g.zero;
  if (g.stepDeg !== 45) w.theta_step_deg = g.stepDeg;
  if (g.toDeg !== 1) w.theta_unit = "rad";
  if (g.radians) w.theta_label_unit = "rad";
  if (g.rLog) w.r_scale = "log";
  if (g.labelAt !== 90) w.r_label_deg = g.labelAt === null ? "off" : g.labelAt;
  return w;
}
