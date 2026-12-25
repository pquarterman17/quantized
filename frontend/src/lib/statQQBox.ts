// The statistics box of a Q-Q plot (plan item 53, S50): Mean, SD, N, the Anderson-Darling statistic and its p-value, with the choice of rows.
// The twin of `calc/figure_qq_stats.py`; the screen and the export print the same lines, pinned by `tests/fixtures/wire/stat_qq_box.json`.
//   * mean, and the SD with the n - 1 denominator;
//   * A2, the Anderson-Darling statistic for normality with the mean and SD estimated from the data (Stephens 1974; it equals scipy's);
//   * p from A*2 = A2 (1 + 0.75/n + 2.25/n^2), D'Agostino & Stephens (1986), Goodness-of-fit techniques, table 4.9, case 3 (as R's nortest::ad.test),
//     for N >= 8. It is the normality test: against another distribution the box says so rather than print a number.
//     On a log value axis (the log-normal plot) it tests ln(value) and its lines say "(ln x)".

import { normCdf } from "./axisScales";

export const QQ_STAT_ROWS = ["mean", "sd", "n", "ad", "p"] as const;
export type QQStatRow = (typeof QQ_STAT_ROWS)[number];
export const QQ_STAT_LABELS: Record<QQStatRow, string> = { mean: "Mean", sd: "SD", n: "N", ad: "Anderson-Darling", p: "p-value" };
export const AD_MIN_N = 8;

/** A saved list of rows, in the canonical order without repeats; undefined when none is left. */
export function cleanQQStats(v: unknown): QQStatRow[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const rows = QQ_STAT_ROWS.filter((r) => v.includes(r));
  return rows.length ? [...rows] : undefined;
}

/** ln of the normal distribution function; the asymptotic series where the function itself underflows, so a far outlier stays finite. */
function logNormCdf(z: number): number {
  if (z > -30) return Math.log(normCdf(z));
  const r = 1 / (z * z);
  return -(z * z) / 2 - Math.log(-z) - 0.5 * Math.log(2 * Math.PI) + Math.log1p(-r + 3 * r * r);
}

/** A2 of a sample for the normal with the sample's own mean and SD (n >= 3). */
export function andersonDarlingA2(x: readonly number[]): number {
  const v = [...x].sort((a, b) => a - b);
  const n = v.length;
  const mean = v.reduce((s, a) => s + a, 0) / n;
  const sd = Math.sqrt(v.reduce((s, a) => s + (a - mean) ** 2, 0) / (n - 1));
  const z = v.map((a) => (a - mean) / sd);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (2 * (i + 1) - 1) * (logNormCdf(z[i]) + logNormCdf(-z[n - 1 - i]));
  return -n - sum / n;
}

export function adPValue(a2: number, n: number): number {
  const a = a2 * (1 + 0.75 / n + 2.25 / (n * n));
  if (a < 0.2) return 1 - Math.exp(-13.436 + 101.14 * a - 223.73 * a * a);
  if (a < 0.34) return 1 - Math.exp(-8.318 + 42.796 * a - 59.938 * a * a);
  if (a < 0.6) return Math.exp(0.9177 - 4.279 * a - 1.38 * a * a);
  if (a < 10) return Math.exp(1.2937 - 5.709 * a + 0.0186 * a * a);
  return 3.7e-24;
}

/** Four significant digits, written out (no exponent down to 1e-6). */
export function fmt4(v: number): string {
  if (v === 0) return "0";
  return Math.abs(v) < 1e-6 ? v.toExponential(3) : String(Number(v.toPrecision(4)));
}

/** The text lines of `rows` (drawn in the canonical order) for the finite sample `obs` against `dist`. */
export function qqStatsLines(obs: readonly number[], rows: readonly QQStatRow[], dist: string, log = false): string[] {
  const v = obs.filter(Number.isFinite);
  const n = v.length;
  const want = QQ_STAT_ROWS.filter((r) => rows.includes(r));
  const mean = n ? v.reduce((s, a) => s + a, 0) / n : NaN;
  const sd = n > 1 ? Math.sqrt(v.reduce((s, a) => s + (a - mean) ** 2, 0) / (n - 1)) : NaN;
  const out: string[] = [];
  for (const r of want) {
    if (r === "mean") out.push(`Mean = ${fmt4(mean)}`);
    else if (r === "sd") out.push(`SD = ${Number.isFinite(sd) ? fmt4(sd) : "n/a"}`);
    else if (r === "n") out.push(`N = ${n}`);
  }
  if (want.includes("ad") || want.includes("p")) {
    if (dist !== "norm") out.push("A-D, p: normal distribution only");
    else if (n < AD_MIN_N) out.push(`A-D, p: need N >= ${AD_MIN_N}`);
    else if (!(sd > 0)) out.push("A-D, p: all values are equal");
    else {
      const a2 = andersonDarlingA2(log ? v.map(Math.log) : v);
      const p = adPValue(a2, n);
      const of = log ? " (ln x)" : "";
      if (want.includes("ad")) out.push(`A-D${of} = ${fmt4(a2)}`);
      if (want.includes("p")) out.push(p < 0.001 ? `p${of} < 0.001` : `p${of} = ${p.toFixed(3)}`);
    }
  }
  return out;
}
