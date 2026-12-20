// All approach/retract pairs of one worksheet through the same analysis (pure of React):
// one row per pair and the mean and standard deviation of each column.

import { forceAnalyze, type ForceBody } from "../../../lib/api/forceCurve";
import { fmtNum } from "../../../lib/format";
import type { ForcePair } from "./forceGuess";
import { forceBody, type ForceSettings } from "./forceRequest";
import { FORCE_SUMMARY_HEADERS, forceSummaryValues } from "./forceTable";

export interface PairRow { label: string; values: (string | number | null)[] }

export async function analysePairs(pairs: ForcePair[], z: number[], cols: Map<number, number[]>, s: ForceSettings): Promise<PairRow[]> {
  const rows: PairRow[] = [];
  for (const p of pairs) {
    try {
      const body = forceBody({ ...s, layout: "columns" }, z, cols.get(p.defl)!, cols.get(p.retract)!);
      if (typeof body === "string") throw new Error(body);
      const res = await forceAnalyze(body as ForceBody);
      rows.push({ label: p.label, values: forceSummaryValues(res) });
    } catch (e) {
      rows.push({ label: p.label, values: FORCE_SUMMARY_HEADERS.map((_, i) => (i === FORCE_SUMMARY_HEADERS.length - 1 ? (e instanceof Error ? e.message : "failed") : null)) });
    }
  }
  return rows;
}

/** Mean and sample standard deviation of each numeric column over the rows that have it. */
export function pairStats(rows: PairRow[]): { mean: (number | null)[]; sd: (number | null)[]; n: number[] } {
  const k = FORCE_SUMMARY_HEADERS.length - 1;
  const mean: (number | null)[] = [], sd: (number | null)[] = [], n: number[] = [];
  for (let j = 0; j < k; j++) {
    const v = rows.map((r) => r.values[j]).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
    n.push(v.length);
    const m = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    mean.push(m);
    sd.push(v.length > 1 && m !== null ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)) : null);
  }
  return { mean, sd, n };
}

export function pairsCsv(rows: PairRow[]): string {
  const q = (t: string | number | null): string => { const s = t === null ? "" : String(t); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const { mean, sd } = pairStats(rows);
  const lines = [["pair", ...FORCE_SUMMARY_HEADERS].map(q).join(",")];
  rows.forEach((r) => lines.push([r.label, ...r.values].map(q).join(",")));
  lines.push(["mean", ...mean, ""].map(q).join(","), ["standard deviation", ...sd, ""].map(q).join(","));
  return lines.join("\r\n") + "\r\n";
}

export const cell = (v: string | number | null): string => (typeof v === "number" ? fmtNum(v) : v ?? "");
