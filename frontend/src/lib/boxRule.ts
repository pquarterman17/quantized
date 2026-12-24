// The numbers of a box: one quantile rule and one whisker rule, as plain data. The TypeScript twin of
// `calc/box_rule.py`; `tests/fixtures/wire/box_rule.json` holds both to the same numbers (Origin's own percentile read-back).
// `quantile`: linear (numpy, the default for a user's own data), avg (Origin's default: EDF with averaging), nearest, edf,
// weibull ((n+1)p), np (np). `whisker`: iqr (most extreme datum within k x IQR), range, pct (lo/hi percentiles), sd, se
// (mean +/- k x SD / SE), none. The empty rule is today's default: linear quartiles, 1.5 x IQR whiskers.
export type BoxQuantile = "linear" | "avg" | "nearest" | "edf" | "weibull" | "np";
export const BOX_QUANTILES: readonly BoxQuantile[] = ["linear", "avg", "nearest", "edf", "weibull", "np"];
export type BoxWhisker = "iqr" | "range" | "pct" | "sd" | "se" | "none";
export interface BoxRule {
  quantile?: BoxQuantile;
  whisker?: BoxWhisker;
  k?: number;
  lo?: number;
  hi?: number;
  /** The box edges as percentiles (25 and 75 by default): the box, the IQR the whiskers are measured from, and the outlier fences follow them. */
  boxLo?: number;
  boxHi?: number;
}
export type FullBoxRule = Required<BoxRule>;

const EPS = 1e-12;

/** The coefficient a whisker rule draws with when none is given: 1.5 x IQR, 1 x SD, 1 x SE (the one place this default lives). */
export function defaultK(whisker: BoxWhisker): number {
  return whisker === "sd" || whisker === "se" ? 1 : 1.5;
}

export function checkBoxRule(r: BoxRule | undefined): FullBoxRule {
  const out = { quantile: "linear", whisker: "iqr", lo: 5, hi: 95, boxLo: 25, boxHi: 75, ...r } as FullBoxRule;
  out.k = r?.k ?? defaultK(out.whisker);
  if (!(Number.isFinite(out.k) && out.k >= 0)) throw new Error("whisker coefficient must be a finite number >= 0");
  if (!(out.lo >= 0 && out.lo < out.hi && out.hi <= 100)) throw new Error("whisker percentiles need 0 <= lo < hi <= 100");
  if (!(out.boxLo >= 0 && out.boxLo < 50 && out.boxHi > 50 && out.boxHi <= 100)) throw new Error("box edge percentiles need 0 <= low < 50 < high <= 100");
  return out;
}

/** The p-th percent point of an ASCENDING sorted array under one quantile rule. */
export function percentileBy(x: readonly number[], p: number, quantile: BoxQuantile = "linear"): number {
  const n = x.length;
  if (quantile === "linear") {
    if (n === 1) return x[0];
    const rank = (p / 100) * (n - 1);
    const lo = Math.floor(rank);
    return x[lo] + (rank - lo) * (x[Math.ceil(rank)] - x[lo]);
  }
  const at = (i: number) => x[Math.min(Math.max(i, 1), n) - 1];
  const t = ((quantile === "weibull" ? n + 1 : n) * p) / 100;
  const j = Math.floor(t + EPS);
  const g = t - j;
  const exact = Math.abs(g) < EPS;
  if (quantile === "avg") return exact ? (at(j) + at(j + 1)) / 2 : at(j + 1);
  if (quantile === "edf") return exact ? at(j) : at(j + 1);
  if (quantile === "nearest") {
    if (Math.abs(g - 0.5) < EPS) return j % 2 === 0 ? at(j) : at(j + 1);
    return at(Math.round(t));
  }
  return at(j) + g * (at(j + 1) - at(j));
}

/** The two whisker ends of an ascending sorted sample under a checked rule (`sd` is NaN below two values). */
export function whiskerEnds(s: readonly number[], q1: number, q3: number, mean: number, sd: number, r: FullBoxRule): [number, number] {
  const { whisker: kind, k } = r;
  if (kind === "none") return [q1, q3];
  if (kind === "range") return [s[0], s[s.length - 1]];
  if (kind === "pct") return [percentileBy(s, r.lo, r.quantile), percentileBy(s, r.hi, r.quantile)];
  if (kind === "sd" || kind === "se") {
    const half = s.length >= 2 ? k * (kind === "sd" ? sd : sd / Math.sqrt(s.length)) : 0;
    return [mean - half, mean + half];
  }
  const iqr = q3 - q1;
  const below = s.find((x) => x >= q1 - k * iqr);
  const above = [...s].reverse().find((x) => x <= q3 + k * iqr);
  return [Math.min(below ?? q1, q1), Math.max(above ?? q3, q3)]; // never inside the box
}

const QUANTILES: readonly BoxQuantile[] = ["linear", "avg", "nearest", "edf", "weibull", "np"];
const WHISKERS: readonly BoxWhisker[] = ["iqr", "range", "pct", "sd", "se", "none"];

/** A saved or imported rule as a clean one: well-formed fields only, nothing that equals the default (linear quartiles,
 *  1.5 x IQR whiskers, 5/95 percentiles), `undefined` when no field is left. Never throws. */
export function cleanBoxRule(v: unknown): BoxRule | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const out: BoxRule = {};
  if (QUANTILES.includes(o.quantile as BoxQuantile) && o.quantile !== "linear") out.quantile = o.quantile as BoxQuantile;
  const whisker = WHISKERS.includes(o.whisker as BoxWhisker) ? (o.whisker as BoxWhisker) : "iqr";
  if (whisker !== "iqr") out.whisker = whisker;
  const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  if (num(o.k) && o.k >= 0 && o.k <= 100 && (whisker === "iqr" || whisker === "sd" || whisker === "se") && o.k !== defaultK(whisker)) out.k = o.k;
  if (whisker === "pct" && num(o.lo) && num(o.hi) && o.lo >= 0 && o.lo < o.hi && o.hi <= 100 && (o.lo !== 5 || o.hi !== 95)) Object.assign(out, { lo: o.lo, hi: o.hi });
  if (num(o.boxLo) && num(o.boxHi) && o.boxLo >= 0 && o.boxLo < 50 && o.boxHi > 50 && o.boxHi <= 100 && (o.boxLo !== 25 || o.boxHi !== 75)) Object.assign(out, { boxLo: o.boxLo, boxHi: o.boxHi });
  return Object.keys(out).length ? out : undefined;
}

/** The coefficient a whisker rule draws with (`iqr` 1.5, `sd` / `se` 1; none for the others). */
export function ruleCoefficient(r: BoxRule | undefined): number | null {
  const w = r?.whisker ?? "iqr";
  return w === "iqr" || w === "sd" || w === "se" ? (r?.k ?? defaultK(w)) : null;
}

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th", 5 -> "5th". */
function ordinal(n: number): string {
  const tail = Number.isInteger(n) && (n % 100 < 11 || n % 100 > 13) ? ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] : undefined;
  return `${n}${tail ?? "th"}`;
}

/** The sentence a figure carries for a non-default rule ("Quartiles: Origin's rule (averaged ranks). Whiskers: mean +/- 1 SD."),
 *  `null` for the default. Screen footnote and export caption say the same words. */
export function boxRuleNote(rule: BoxRule | undefined): string | null {
  const r = cleanBoxRule(rule);
  if (!r) return null;
  const k = ruleCoefficient(r);
  const kk = k === null ? "" : `${k} x `;
  const w = r.whisker ?? "iqr";
  const whiskers: Record<BoxWhisker, string> = {
    iqr: `${kk}IQR`, range: "min to max", pct: `${ordinal(r.lo ?? 5)} to ${ordinal(r.hi ?? 95)} percentile`,
    sd: `mean +/- ${kk}SD`, se: `mean +/- ${kk}SE`, none: "none",
  };
  const quartiles: Record<BoxQuantile, string> = {
    linear: "linear", avg: "Origin's rule (averaged ranks)", nearest: "nearest rank", edf: "empirical distribution",
    weibull: "weighted (n+1)p", np: "weighted np",
  };
  const edges = r.boxLo !== undefined ? `Box: ${ordinal(r.boxLo)} to ${ordinal(r.boxHi ?? 75)} percentile.` : null;
  const parts = [edges, r.quantile ? `Quartiles: ${quartiles[r.quantile]}.` : null, w !== "iqr" || r.k !== undefined ? `Whiskers: ${whiskers[w]}.` : null];
  return parts.filter((p) => p).join(" ");
}
