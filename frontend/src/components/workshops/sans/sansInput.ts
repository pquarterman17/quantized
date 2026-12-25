// Small-angle scattering window: reading the worksheet (pure). Which column is Q,
// I, its error and the slit width, and what unit Q is in, from the names and units
// the file gave. A wrong guess is shown in the pickers and can be changed.

import { inverseLength } from "../../../lib/inverseLength";
import type { DataStruct } from "../../../lib/types";

export type QUnit = "1/A" | "1/nm";

export const Q_UNIT_OPTIONS: { value: QUnit; label: string }[] = [
  { value: "1/A", label: "Q in 1/Å" },
  { value: "1/nm", label: "Q in 1/nm" },
];

export interface SansPicks {
  q: number; // -1 = the worksheet's X column
  i: number;
  di: number | null;
  dql: number | null;
  /** The pinhole resolution (Gaussian sigma of Q at each point), e.g. NG7's Qdev. */
  dq: number | null;
}

const name = (d: DataStruct, k: number): string => d.labels[k] ?? "";

/** Q unit from the column's unit text, then its name; null when neither says (the caller then assumes 1/Å and says so). */
export function guessQUnit(unit: string, label: string): QUnit | null {
  const t = `${unit} ${label}`;
  if (/nm\s*(\^?\s*[-\u2212\u207b]\s*1|\u207b\u00b9)|1\s*\/\s*nm/i.test(t)) return "1/nm";
  if (/[\u00c5\u212b]|\bA\s*(\^?\s*[-\u2212\u207b]\s*1|\u207b\u00b9)|1\s*\/\s*(A|\u00c5|ang)/i.test(t)) return "1/A";
  const per = inverseLength(unit);
  return per === "nm" ? "1/nm" : per ? "1/A" : null;
}

/** The Q, I, dI, dQl (slit) and dQ (pinhole) columns of a worksheet, by name. */
export function guessPicks(d: DataStruct): SansPicks {
  const labels = d.labels;
  const find = (re: RegExp): number | null => {
    const k = labels.findIndex((l) => re.test(l.trim()));
    return k >= 0 ? k : null;
  };
  const dql = find(/^dQl$/i);
  const dq = find(/^(q\s*dev|d\s*q|dq\s*(x|mean)?|sigma[\s_]*q|σ[\s_]*q|q\s*sigma|q\s*res(olution)?|dqres)$/i);
  const di = find(/^(i\s*dev|di|d\s*i|err(or)?|sigma|σ|stdev|i\s*err(or)?|std)$/i);
  let i = find(/^(i|i\(q\)|intensity|i\s*abs|counts)$/i);
  if (i === null) i = labels.findIndex((_, k) => k !== di && k !== dql && k !== dq && !/^(q|dq)/i.test(name(d, k)));
  if (i < 0) i = 0;
  const qCol = find(/^q(mean|\b)/i);
  const xName = String(d.metadata?.["x_column_name"] ?? "");
  const qIsX = /^q\b|wave\s*vector|momentum/i.test(xName) || qCol === null;
  return { q: qIsX ? -1 : (qCol as number), i, di, dql, dq };
}

/** The slit length of data that carry a dQl column (largest value), else null. */
export function slitLength(dql: readonly number[] | undefined): number | null {
  if (!dql || dql.length === 0) return null;
  let m = 0;
  for (const v of dql) if (Number.isFinite(v) && Math.abs(v) > m) m = Math.abs(v);
  return m > 0 ? m : null;
}

export const lengthUnit = (u: QUnit): string => (u === "1/A" ? "Å" : "nm");
export const qLabel = (u: QUnit): string => (u === "1/A" ? "Å⁻¹" : "nm⁻¹");
