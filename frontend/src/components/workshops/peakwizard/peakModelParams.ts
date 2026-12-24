// Peak analyzer — the mixed-shape model's parameter set (audit P2.4 slice 2).
// Pure: seeds, edits and serialises the parameters `/api/peaks/model-fit`
// takes (backend contract: src/quantized/calc/peak_model.py's header). Peak i
// owns `p{i}.{center,height,fwhm,eta,fwhm_g,fwhm_l}` by shape; the background
// owns `bg.c0..c2`, a polynomial in (x - xRef). Every name, kind and field
// table here mirrors that module — the backend re-validates everything, so a
// drift fails loudly as an ASCII 422 the wizard shows, never a silent misfit.
//
// SEEDS (what a user who touches nothing gets): centres from the detected
// peaks, bounded to the fitted window; heights = detected apex minus the
// seeded background at that centre, min 0 (peaks, not dips); FWHM from
// detection, max = the window span; eta 0.5 in the backend's default [0, 1];
// a Voigt splits the detected FWHM into fwhm_g = fwhm_l = 0.61 x FWHM (the
// Olivero-Longbothum total of that pair is ~1.0 x FWHM); the background
// polynomial goes through the mean of the first and last 5 % of points.
//
// EDITS (slice 3): the table a user sees is `applyEdits(seedSetup(...),
// fit)` — the seed for the current data, overlaid field by field with the
// user's edits from the recipe's fit section (lib/peakRecipeFit.ts, keyed by
// these same parameter names). `recordEdits` turns a table change back into
// those field edits. So a stored edit survives any re-seed, and every field
// the user never touched follows the data.

import { directionField, type PeakDirection } from "../../../lib/peakDirection";
import { seedLimits, windowData, type PeakSpan } from "./peakFitWindowRule";
import {
  dropTie, paramKind, type ModelBackground, type ModelShape, type ParamEdit, type PeakRecipeFit, type TieOp,
} from "../../../lib/peakRecipeFit";

export { paramKind, type ModelBackground, type ModelShape, type TieOp };

export const MODEL_SHAPES: { value: ModelShape; label: string }[] = [
  { value: "gaussian", label: "Gaussian" },
  { value: "lorentzian", label: "Lorentzian" },
  { value: "pseudo_voigt", label: "Pseudo-Voigt" },
  { value: "voigt", label: "Voigt" },
  { value: "split_gaussian", label: "Asym. Gaussian (split)" },
  { value: "split_lorentzian", label: "Asym. Lorentzian (split)" },
  { value: "split_pseudo_voigt", label: "Asym. pseudo-Voigt (split)" },
  { value: "pearson_vii", label: "Pearson VII" },
  { value: "fano", label: "Fano / BWF" },
  { value: "doniach_sunjic", label: "Doniach–Šunjić" },
];
/** Shapes whose integral diverges (no area, so no area-ratio tie). */
export const NO_AREA_SHAPES: ReadonlySet<string> = new Set(["fano", "doniach_sunjic"]);
export const MODEL_BACKGROUNDS: { value: ModelBackground; label: string }[] = [
  { value: "none", label: "None" },
  { value: "constant", label: "Constant" },
  { value: "linear", label: "Linear" },
  { value: "quadratic", label: "Quadratic" },
];

const SHAPE_FIELDS: Record<ModelShape, readonly string[]> = {
  gaussian: ["center", "height", "fwhm"],
  lorentzian: ["center", "height", "fwhm"],
  pseudo_voigt: ["center", "height", "fwhm", "eta"],
  voigt: ["center", "height", "fwhm_g", "fwhm_l"],
  split_gaussian: ["center", "height", "fwhm_left", "fwhm_right"],
  split_lorentzian: ["center", "height", "fwhm_left", "fwhm_right"],
  split_pseudo_voigt: ["center", "height", "fwhm_left", "fwhm_right", "eta"],
  pearson_vii: ["center", "height", "fwhm", "m"],
  fano: ["center", "height", "fwhm", "inv_q"],
  doniach_sunjic: ["center", "height", "fwhm", "alpha"],
};
/** Start values of the shape parameters that are not widths or eta. */
const SHAPE_SEEDS: Record<string, number> = { m: 1.5, inv_q: 0, alpha: 0.1 };
const BG_TERMS: Record<ModelBackground, number> = { none: 0, constant: 1, linear: 2, quadratic: 3 };
/** fwhm_g = fwhm_l = VOIGT_SPLIT x FWHM gives a Voigt of ~that FWHM. */
const VOIGT_SPLIT = 0.61;

export interface ModelParam {
  name: string;
  value: number;
  vary: boolean;
  min: number | null;
  max: number | null;
  tie: string | null;
  /** How a tied row follows its target (absent = "equal", a plain copy);
   *  `tieCoef` is the offset or ratio, fitted when `tieCoefVary`. */
  tieOp?: TieOp;
  tieCoef?: number;
  tieCoefVary?: boolean;
}

export interface ModelSetup {
  shapes: ModelShape[];
  background: ModelBackground;
  params: ModelParam[];
  /** The background's reference x (sent as `bg_x_ref`): the window's middle. */
  xRef: number;
  /** Share-FWHM memory: each root width the toggle forced to vary -> the
   *  `vary` it had before, restored when sharing is turned off. */
  shareVary: Record<string, boolean>;
  /** "down": the peaks are dips; heights start negative and are bounded above by 0 (absent: peaks, bounded below by 0). */
  direction?: PeakDirection;
}

/** A detected/added candidate, in the wizard's working (baseline-corrected)
 *  coordinates: apex = height + bg (lib/peakTable.ts's `Peak`). */
export interface SeedPeak {
  center: number;
  height: number;
  bg: number;
  fwhm: number;
}

/** The recipe's global shape as this engine's default: the classic engine's
 *  Split Pearson VII / TCH-pV have no equivalent here -> pseudo-Voigt. */
export function shapeFromGlobal(global: string): ModelShape {
  if (global === "Gaussian") return "gaussian";
  if (global === "Lorentzian") return "lorentzian";
  return "pseudo_voigt";
}

/** "linear background", or "no background" for none. */
export const backgroundLabel = (background: string): string =>
  background === "none" ? "no background" : `${background} background`;

/** The recipe's background degree (0..6) as this engine's background. */
export function backgroundFromDegree(degree: number): ModelBackground {
  if (degree <= 0) return "constant";
  return degree === 1 ? "linear" : "quadratic";
}

/** Why the default background differs from the recipe's degree, or null. */
export function backgroundNote(degree: number): string | null {
  return degree > 2
    ? `background degree ${degree} has no equivalent here: quadratic is the highest this engine fits`
    : null;
}

export function paramNames(shapes: readonly ModelShape[], background: ModelBackground): string[] {
  const names = shapes.flatMap((s, i) => SHAPE_FIELDS[s].map((f) => `p${i}.${f}`));
  for (let k = 0; k < BG_TERMS[background]; k++) names.push(`bg.c${k}`);
  return names;
}

/** "#2 FWHM" for "p1.fwhm", "bg c1" for "bg.c1" — the table's row label. */
export function paramLabel(name: string): string {
  const m = /^p(\d+)\.(.+)$/.exec(name);
  if (!m) return name.replace(".", " ");
  const named: Record<string, string> = { fwhm: "FWHM", eta: "η", alpha: "α", inv_q: "1/q" };
  const field = named[m[2]] ?? m[2].replace("fwhm_", "FWHM ");
  return `#${Number(m[1]) + 1} ${field}`;
}

function mean(v: readonly number[]): number {
  return v.reduce((a, b) => a + b, 0) / v.length;
}

/** Background seed coefficients in (x - xRef), from the window's two ends. */
function seedBackground(
  x: readonly number[], y: readonly number[], bg: ModelBackground, xRef: number, direction: PeakDirection = "up",
): number[] {
  const n = Math.min(x.length, y.length);
  if (BG_TERMS[bg] === 0 || n === 0) return [];
  const k = Math.max(1, Math.round(n * 0.05));
  const yL = mean(y.slice(0, k));
  const yR = mean(y.slice(n - k, n));
  if (bg === "constant") return [direction === "down" ? Math.max(yL, yR) : Math.min(yL, yR)]; // the lower end of peaks, the higher end of dips
  const xL = mean(x.slice(0, k));
  const xR = mean(x.slice(n - k, n));
  const slope = xR !== xL ? (yR - yL) / (xR - xL) : 0;
  const c = [yL + slope * (xRef - xL), slope];
  return bg === "quadratic" ? [...c, 0] : c;
}

function bgAt(coeffs: readonly number[], x: number, xRef: number): number {
  return coeffs.reduce((acc, c, k) => acc + c * (x - xRef) ** k, 0);
}

/** Fresh parameters for these peaks/shapes/background over (x, y). A
 *  `linkMode` of "Shared FWHM" (+ eta) — the classic engine's width link —
 *  pre-applies the matching ties so the recipe's intent carries over. */
export function seedSetup(
  peaks: readonly SeedPeak[],
  shapes: readonly ModelShape[],
  background: ModelBackground,
  x: readonly number[],
  y: readonly number[],
  linkMode = "None",
  direction: PeakDirection = "up",
): ModelSetup {
  // Loops, not Math.min(...x): a spread of a 100k-point window can overflow
  // the call stack.
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of x) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (!(hi >= lo)) { lo = 0; hi = 1; }
  const span = hi - lo || 1;
  const xRef = 0.5 * (lo + hi);
  let yScale = 0;
  for (const v of y) if (Number.isFinite(v)) yScale = Math.max(yScale, Math.abs(v));
  yScale ||= 1;
  const bg = seedBackground(x, y, background, xRef, direction);
  const dip = direction === "down";
  const params: ModelParam[] = [];
  const free = (name: string, value: number, min: number | null, max: number | null): ModelParam => ({
    name, value, vary: true, min, max, tie: null,
  });
  const widths = peaks.map((p) => Math.min(span, Number.isFinite(p.fwhm) && p.fwhm > 0 ? p.fwhm : span / 50));
  // Default limits: each peak inside its own window (./peakFitWindowRule), not the whole range.
  const limits = seedLimits(peaks.map((p, i) => ({ center: p.center, fwhm: widths[i] })));
  peaks.forEach((p, i) => {
    const center = Math.min(hi, Math.max(lo, p.center));
    const width = widths[i];
    const [cLo, cHi] = limits[i].centre;
    const above = p.height + p.bg - bgAt(bg, center, xRef);
    const height = dip ? Math.min(above, -0.01 * yScale) : Math.max(above, 0.01 * yScale);
    for (const f of SHAPE_FIELDS[shapes[i] ?? "gaussian"]) {
      const name = `p${i}.${f}`;
      if (f === "center") params.push(free(name, center, Math.max(lo, Math.min(cLo, center)), Math.min(hi, Math.max(cHi, center))));
      else if (f === "height") params.push(dip ? free(name, height, null, 0) : free(name, height, 0, null));
      else if (f === "fwhm" || f === "fwhm_left" || f === "fwhm_right") params.push(free(name, width, null, Math.max(width, limits[i].widthMax)));
      else if (f === "eta") params.push(free(name, 0.5, null, null));
      else if (f in SHAPE_SEEDS) params.push(free(name, SHAPE_SEEDS[f], null, null));
      else params.push(free(name, VOIGT_SPLIT * width, null, Math.max(VOIGT_SPLIT * width, limits[i].widthMax)));
    }
  });
  bg.forEach((c, k) => params.push(free(`bg.c${k}`, c, null, null)));
  let out: ModelSetup = { shapes: [...shapes], background, params, xRef, shareVary: {}, ...(dip ? { direction } : {}) };
  if (linkMode.startsWith("Shared FWHM")) out = setFwhmShared(out, true);
  if (linkMode === "Shared FWHM + eta") out = tieToFirst(out, ["eta"], true);
  return out;
}

/** The table the user sees: the fresh seed, overlaid field by field with the
 *  user's edits. Because the seed is recomputed for the current shapes /
 *  background / data, switching the background re-seeds its coefficients AND
 *  the heights measured above it together, while an edited height or
 *  coefficient keeps its edit. An edit whose parameter does not exist here
 *  (a shape without eta, a peak this dataset lacks) waits unused; an edited
 *  tie whose target is missing or of another kind is ignored (the seed's tie
 *  stands) rather than sent to the backend to fail. */
export function applyEdits(seeded: ModelSetup, fit: Pick<PeakRecipeFit, "params" | "shareVary">): ModelSetup {
  const names = new Set(seeded.params.map((p) => p.name));
  const params = seeded.params.map((p) => {
    const e = Object.hasOwn(fit.params, p.name) ? fit.params[p.name] : undefined;
    if (!e) return p;
    const next: ModelParam = { ...p, ...e };
    // A start value typed outside the default window moves the default limit out to it; a typed limit stands.
    if (typeof e.value === "number" && !("min" in e) && next.min !== null && e.value < next.min) next.min = e.value;
    if (typeof e.value === "number" && !("max" in e) && next.max !== null && e.value > next.max) next.max = e.value;
    if (typeof e.tie === "string" && !(names.has(e.tie) && paramKind(e.tie) === paramKind(p.name) && e.tie !== p.name)) {
      next.tie = p.tie;
      next.tieOp = p.tieOp;
      next.tieCoef = p.tieCoef;
      next.tieCoefVary = p.tieCoefVary;
    }
    return next;
  });
  const kept = Object.entries(fit.shareVary).filter(([n]) => names.has(n));
  return { ...seeded, params, shareVary: { ...seeded.shareVary, ...Object.fromEntries(kept) } };
}

/** Fold a table change (`before` -> `after`, same names) into `edits`: every
 *  field that changed becomes (or updates) that parameter's edit. Fields that
 *  did not change are left as they were — never written as `undefined`. */
export function recordEdits(
  edits: Readonly<Record<string, ParamEdit>>,
  before: readonly ModelParam[],
  after: readonly ModelParam[],
): Record<string, ParamEdit> {
  const out: Record<string, ParamEdit> = { ...edits };
  const prev = new Map(before.map((p) => [p.name, p]));
  for (const p of after) {
    const b = prev.get(p.name);
    if (!b) continue;
    const d: ParamEdit = {};
    if (p.value !== b.value) d.value = p.value;
    if (p.vary !== b.vary) d.vary = p.vary;
    if (p.min !== b.min) d.min = p.min;
    if (p.max !== b.max) d.max = p.max;
    if (p.tie !== b.tie) d.tie = p.tie;
    if (p.tieOp !== b.tieOp) d.tieOp = p.tieOp;
    if (p.tieCoef !== b.tieCoef) d.tieCoef = p.tieCoef;
    if (p.tieCoefVary !== b.tieCoefVary) d.tieCoefVary = p.tieCoefVary;
    if (Object.keys(d).length === 0) continue;
    const merged: ParamEdit = { ...out[p.name], ...d };
    for (const k of Object.keys(merged) as (keyof ParamEdit)[]) if (merged[k] === undefined) delete merged[k];
    out[p.name] = merged;
  }
  return out;
}

export function patchParam(setup: ModelSetup, name: string, patch: Partial<Omit<ModelParam, "name">>): ModelSetup {
  return { ...setup, params: setup.params.map((p) => (p.name === name ? { ...p, ...patch } : p)) };
}

/** Parameters `name` may be tied to: same kind, not itself, and a varying,
 *  untied root (the backend refuses a tie to a fixed parameter). */
export function tieTargets(params: readonly ModelParam[], name: string): string[] {
  const kind = paramKind(name);
  return params
    .filter((p) => p.name !== name && p.tie === null && p.vary && paramKind(p.name) === kind)
    .map((p) => p.name);
}

/** The tie operations a row of this kind may use: an offset for centres, a
 *  ratio for heights and widths, an area ratio for a height whose peak has an
 *  area (mirrors calc/peak_model.py's `_OP_KINDS`). */
export function tieOpsFor(name: string, shapes: readonly ModelShape[]): TieOp[] {
  const kind = paramKind(name);
  if (kind === "center") return ["equal", "offset"];
  if (kind === "width") return ["equal", "ratio"];
  if (kind !== "height") return ["equal"];
  const peak = Number(/^p(\d+)\./.exec(name)?.[1]);
  return NO_AREA_SHAPES.has(shapes[peak]) ? ["equal", "ratio"] : ["equal", "ratio", "area_ratio"];
}

/** The coefficient a fresh tie of `op` starts from (an offset 0, a ratio 1). */
export const tieCoefDefault = (op: TieOp): number => (op === "offset" ? 0 : 1);

const num = (c: number) => String(Number(c.toPrecision(6)));

/** "#1 center + 5", "0.5 × #1 height", "area 0.5 × #1" — a tie in words. */
export function tieText(p: { tie: string | null; tie_op?: string | null; tie_coef?: number | null }): string {
  if (!p.tie) return "";
  const t = paramLabel(p.tie);
  const c = p.tie_coef ?? 0;
  if (p.tie_op === "offset") return `${t} ${c < 0 ? "−" : "+"} ${num(Math.abs(c))}`;
  if (p.tie_op === "ratio") return `${num(c)} × ${t}`;
  if (p.tie_op === "area_ratio") return `area ${num(c)} × ${t.split(" ")[0]}`;
  return t;
}

/** Names of the parameters tied to `name` (they would break if it were fixed). */
export function dependents(params: readonly ModelParam[], name: string): string[] {
  return params.filter((p) => p.tie === name).map((p) => p.name);
}

const WIDTH_FIELDS = ["fwhm", "fwhm_g", "fwhm_l", "fwhm_left", "fwhm_right"];
const fieldOf = (name: string) => name.slice(name.indexOf(".") + 1);

/** A plain copy tie: no operation or coefficient left over from an earlier
 *  expression tie (review M1). */
export const NO_EXPR = { tieOp: undefined, tieCoef: undefined, tieCoefVary: undefined } as const;

/** Peak parameters of each field in `fields`, grouped; the first is the root. */
function groups(params: readonly ModelParam[], fields: readonly string[]): ModelParam[][] {
  return fields
    .map((f) => params.filter((p) => p.name.startsWith("p") && fieldOf(p.name) === f))
    .filter((g) => g.length >= 2);
}

/** Tie every peak's `fields` parameter to the FIRST peak's of the same field.
 *  The ties this ADDS are exactly "to that root", and only untied
 *  parameters get one (a manual tie elsewhere is left alone); a fixed root
 *  is made to vary and its previous `vary` remembered. Off removes exactly
 *  the ties to a root and restores the remembered `vary`. */
function tieToFirst(setup: ModelSetup, fields: readonly string[], on: boolean): ModelSetup {
  const shareVary = { ...setup.shareVary };
  const patch = new Map<string, Partial<ModelParam>>();
  for (const [root, ...rest] of groups(setup.params, fields)) {
    if (on) {
      if (!root.vary && root.tie === null && !(root.name in shareVary)) {
        shareVary[root.name] = false;
        patch.set(root.name, { vary: true });
      }
      for (const p of rest) if (p.tie === null) patch.set(p.name, { tie: root.name, ...NO_EXPR });
    } else {
      for (const p of rest) if (p.tie === root.name) patch.set(p.name, { tie: null, ...NO_EXPR });
      if (root.name in shareVary) {
        patch.set(root.name, { vary: shareVary[root.name] });
        delete shareVary[root.name];
      }
    }
  }
  return {
    ...setup,
    shareVary,
    params: setup.params.map((p) => (patch.has(p.name) ? { ...p, ...patch.get(p.name) } : p)),
  };
}

/** The "share FWHM across peaks" convenience (fwhm, or a Voigt's fwhm_g /
 *  fwhm_l, each to the first peak's of that field); see `tieToFirst` for
 *  exactly which ties it adds and removes. */
export function setFwhmShared(setup: ModelSetup, on: boolean): ModelSetup {
  return tieToFirst(setup, WIDTH_FIELDS, on);
}

/** The table for these peaks and this recipe fit section: the seed (the
 *  recipe's width link included), then the Share-FWHM flag when the user set
 *  one, then the user's edits. Pure; what useModelFit shows and sends. */
export function buildSetup(
  peaks: readonly SeedPeak[],
  fit: PeakRecipeFit,
  model: { shape: string; bgDegree: number; linkMode: string },
  x: readonly number[],
  y: readonly number[],
  direction: PeakDirection = "up",
): ModelSetup {
  const shapes = peaks.map((_, i) => fit.shapes[i] ?? shapeFromGlobal(model.shape));
  const bg = fit.background ?? backgroundFromDegree(model.bgDegree);
  let seeded = seedSetup(peaks, shapes, bg, x, y, model.linkMode, direction);
  if (fit.shareFwhm !== null) seeded = setFwhmShared(seeded, fit.shareFwhm);
  return applyEdits(seeded, fit);
}

/** The Share-FWHM toggle as a recipe change. It sets the FLAG — the ties
 *  themselves are never recorded as edits (a later width-link change would
 *  otherwise be overridden by them), and any tie edit on a width the toggle
 *  governs steps aside so the toggle does what it says. A root the user had
 *  fixed is made to vary while shared and its fixed state restored on
 *  unshare (`shareVary`), as before. `setup` is the table shown now. */
export function withShareFwhm(fit: PeakRecipeFit, setup: ModelSetup, on: boolean): PeakRecipeFit {
  const params: Record<string, ParamEdit> = { ...fit.params };
  const shareVary = { ...fit.shareVary };
  for (const [root, ...rest] of groups(setup.params, WIDTH_FIELDS)) {
    for (const p of rest) {
      const e = params[p.name];
      if (!e || !("tie" in e || "tieOp" in e || "tieCoef" in e || "tieCoefVary" in e)) continue;
      const kept = { ...e };
      dropTie(kept);
      if (Object.keys(kept).length > 0) params[p.name] = kept;
      else delete params[p.name];
    }
    if (on && !root.vary && root.tie === null && !(root.name in shareVary)) {
      shareVary[root.name] = false;
      params[root.name] = { ...params[root.name], vary: true };
    } else if (!on && root.name in shareVary) {
      params[root.name] = { ...params[root.name], vary: shareVary[root.name] };
      delete shareVary[root.name];
    }
  }
  return { ...fit, shareFwhm: on, params, shareVary };
}

/** True when every peak's width is tied to its field's first-peak root. */
export function fwhmShared(params: readonly ModelParam[]): boolean {
  const g = groups(params, WIDTH_FIELDS);
  return g.length > 0 && g.every(([root, ...rest]) =>
    rest.every((p) => p.tie === root.name && (p.tieOp ?? "equal") === "equal"));
}

/** Copy fitted values into the start values (untied parameters, clamped
 *  into their bounds) — "refine from here". */
export function startFromFit(
  params: readonly ModelParam[],
  fitted: readonly { name: string; value: number | null }[],
): ModelParam[] {
  const v = new Map(fitted.map((f) => [f.name, f.value]));
  return params.map((p) => {
    const f = v.get(p.name);
    if (p.tie !== null || f == null || !Number.isFinite(f)) return p;
    const clamped = Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, f));
    return { ...p, value: clamped };
  });
}

/** The `/api/peaks/model-fit` body. `vary` is always explicit (the backend
 *  defaults it to false); a tied parameter's own value/bounds are ignored
 *  there. No x_min/x_max: `x` is the wizard's already range-cut segment, and
 *  re-sending the range only adds a way to fail (lo === hi is a 422).
 *  `yErr` (1σ per point, aligned with `y`) makes it a weighted (χ²) fit. */
export function modelFitBody(
  setup: ModelSetup, x0: number[], y0: number[], yErr0?: number[] | null,
  /** The fitted peaks: only the data inside their windows go (./peakFitWindowRule). */
  fitted?: readonly PeakSpan[],
) {
  const { x, y, yErr } = fitted ? windowData(x0, y0, yErr0, fitted) : { x: x0, y: y0, yErr: yErr0 };
  return {
    x,
    y,
    ...(yErr ? { y_err: yErr } : {}),
    shapes: setup.shapes,
    background: setup.background,
    parameters: setup.params.map((p) => ({
      name: p.name, value: p.value, vary: p.vary, min: p.min, max: p.max, tie: p.tie,
      // An expression tie only with a target (the backend refuses one without).
      ...(p.tie !== null && p.tieOp && p.tieOp !== "equal"
        ? { tie_op: p.tieOp, tie_coef: p.tieCoef ?? tieCoefDefault(p.tieOp), tie_coef_vary: p.tieCoefVary ?? false }
        : {}),
    })),
    bg_x_ref: setup.xRef,
    ...directionField(setup.direction ?? "up"),
  };
}
