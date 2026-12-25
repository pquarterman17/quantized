// All approach/retract pairs of one worksheet through the same analysis (pure of React):
// one row per pair and the mean and standard deviation of each column.

import { forceAnalyze, type ForceBody } from "../../../lib/api/forceCurve";
import { csvTextCell } from "../../../lib/csvCell";
import { fmtNum } from "../../../lib/format";
import { retractUnitProblem, type ForcePair } from "./forceGuess";
import { forceBody, type ForceSettings } from "./forceRequest";
import { FORCE_SUMMARY_HEADERS, forceSummaryValues } from "./forceTable";

export interface PairRow { label: string; values: (string | number | null)[] }

/** A pair with its own Z columns (null: the panel's Z) and the units its columns are read in. */
export interface PairRun extends ForcePair {
  z?: number | null;
  zr?: number | null;
  zUnit?: string;
  deflUnit?: string;
  /** What the two deflection columns state. */
  stated?: { defl: string; retract: string };
}

export async function analysePairs(pairs: PairRun[], z: number[], cols: Map<number, number[]>, s: ForceSettings): Promise<PairRow[]> {
  const rows: PairRow[] = [];
  for (const p of pairs) {
    try {
      // no own Z on the sheet: the panel's Z; else the pair's own (-1 = the sheet's X axis)
      const zOf = (c: number | null | undefined): number[] => (c === null || c === undefined ? z : cols.get(c)!);
      const deflUnit = p.deflUnit ?? s.deflUnit;
      const problem = p.stated ? retractUnitProblem(p.stated.defl, p.stated.retract, deflUnit) : null;
      if (problem) throw new Error(problem);
      const body = forceBody({ ...s, layout: "columns", zUnit: p.zUnit ?? s.zUnit, deflUnit }, zOf(p.z), cols.get(p.defl)!, cols.get(p.retract)!, p.z === p.zr ? null : zOf(p.zr));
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
  const q = (t: string | number | null): string => csvTextCell(t === null ? "" : String(t));
  const { mean, sd } = pairStats(rows);
  const lines = [["pair", ...FORCE_SUMMARY_HEADERS].map(q).join(",")];
  rows.forEach((r) => lines.push([r.label, ...r.values].map(q).join(",")));
  lines.push(["mean", ...mean, ""].map(q).join(","), ["standard deviation", ...sd, ""].map(q).join(","));
  return lines.join("\r\n") + "\r\n";
}

export const cell = (v: string | number | null): string => (typeof v === "number" ? fmtNum(v) : v ?? "");
