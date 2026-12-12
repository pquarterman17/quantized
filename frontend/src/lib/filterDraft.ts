// What a person types for one condition of the worksheet filter, and what is saved for it (the entries of lib/filterEngine.ts).
// The filter bar and the Data filter window both edit `Dataset.filter`; this is their shared language: the operators a column
// offers, the typed values read (dates as dates, in the column's pattern or ISO), the entry that is written, and the words on a
// chip. A condition the old window could hold is written as the old window's predicate (">= 5" is a range, "is one of" on a
// category is a set), so a file that holds only those still opens in v0.46.0.

import { categoricalLevels } from "./categorical";
import { columnTimeKind } from "./columnKind";
import { AUTO, DEFAULT_PATTERN, SAMPLE_INSTANT, type ColumnTime, formatTimeCell } from "./columnTime";
import { parseTimeCell } from "./columnTimeParse";
import { columnTypeOf } from "./cellText";
import { kindFor } from "./datafilter";
import { textColumnEntries } from "./originTextColumnCells";
import type { ColumnFilter, Dataset } from "./types";

export type DraftOp = "=" | "!=" | "<" | "<=" | ">" | ">=" | "between" | "empty" | "full" | "is" | "isnt" | "has" | "starts" | "in";

export const OP_LABEL: Record<DraftOp, string> = {
  "=": "=", "!=": "≠", "<": "<", "<=": "≤", ">": ">", ">=": "≥", between: "between", empty: "is empty", full: "is not empty",
  is: "is", isnt: "is not", has: "contains", starts: "begins with", in: "is one of",
};

export interface FilterDraft {
  col: number;
  op: DraftOp;
  v1: string;
  v2: string;
}

export type ColumnClass = "number" | "category" | "text" | "mixed";

/** The text SIDECAR columns of a sheet (a CSV "Group" of strings, `metadata.text_columns`): offered after the numbered ones. In a draft they
 *  are numbered -2, -3, ... (`col = -2 - i`); the entry written names the column (`tname`), as a sidecar has no column number. */
export const sidecarNames = (ds: Dataset): string[] => textColumnEntries(ds.data).map(([n]) => n);
export const sidecarCol = (ds: Dataset, name: string): number => {
  const i = sidecarNames(ds).indexOf(name);
  return i < 0 ? -1 : -2 - i;
};
const sidecarAt = (ds: Dataset, col: number): string | undefined => (col <= -2 ? sidecarNames(ds)[-2 - col] : undefined);

/** What kind of tests column `col` (-1 = X, <= -2 a text sidecar) takes. */
export function columnClass(ds: Dataset, col: number): ColumnClass {
  if (col <= -2) return "text";
  if (col < 0) return "number";
  if (categoricalLevels(ds.data, col)) return "category";
  const t = columnTypeOf(ds, col);
  return t === "complex" ? "number" : t; // a complex column's own values are Re(Z), as its name says: tests read the real part
}

const NUMBER_OPS: DraftOp[] = ["=", "!=", "<", "<=", ">", ">=", "between", "empty", "full"];
const TEXT_OPS: DraftOp[] = ["is", "isnt", "has", "starts", "in", "empty", "full"];

/** The operators offered for a column, in the order shown. */
export function opsFor(ds: Dataset, col: number): DraftOp[] {
  const k = columnClass(ds, col);
  return k === "number" ? NUMBER_OPS : k === "mixed" ? [...NUMBER_OPS.slice(0, 7), "is", "isnt", "has", "starts", "in", "empty", "full"] : TEXT_OPS;
}

/** What the operator needs typed: nothing, one value, two values. */
export const operands = (op: DraftOp): 0 | 1 | 2 => (op === "empty" || op === "full" ? 0 : op === "between" ? 2 : 1);

/** The pattern a typed date is read in: a flagged column (`auto`) reads ISO, like typing into the sheet does. */
function readIn(ct: ColumnTime | null): ColumnTime | null {
  return ct && ct.pattern === AUTO ? { kind: ct.kind, pattern: ct.kind === "date" ? "YYYY-MM-DD" : DEFAULT_PATTERN[ct.kind] } : ct;
}

/** A date, time, month or weekday column: what to type. */
export function timeExample(ds: Dataset, col: number): string | undefined {
  const ct = readIn(columnTimeKind(ds, col));
  return ct ? (ct.kind === "date" ? formatTimeCell(SAMPLE_INSTANT, ct) : ct.kind === "time" ? "15:04" : ct.kind === "month" ? "Mar" : "Tue") : undefined;
}

function readNumber(ds: Dataset, col: number, text: string): { value: number } | { error: string } {
  if (text.trim() === "") return { error: "type a value" };
  const ct = readIn(columnTimeKind(ds, col));
  if (ct) {
    const r = parseTimeCell(text, ct);
    return "value" in r ? { value: r.value } : { error: `"${text}": ${r.error}` };
  }
  const v = Number(text);
  return Number.isFinite(v) ? { value: v } : { error: `"${text}" is not a number` };
}

/** The texts of an "is one of" list: separated by commas or semicolons. */
export const splitTexts = (s: string): string[] => [...new Set(s.split(/[;,]/).map((t) => t.trim()).filter((t) => t !== ""))];

/** The entry a draft means, or why it cannot be read. */
export function entryOf(ds: Dataset, d: FilterDraft): { entry: ColumnFilter } | { error: string } {
  const { col, op } = d;
  const side = sidecarAt(ds, col);
  if (col >= ds.data.labels.length || (col < -1 && side === undefined)) return { error: "pick a column" };
  if (!opsFor(ds, col).includes(op)) return { error: "that test does not apply to this column" };
  if (side !== undefined) {
    if (op === "empty" || op === "full") return { entry: { col: -1, kind: "cond", op, tname: side } };
    const texts = op === "in" ? splitTexts(d.v1) : [d.v1.trim()].filter((t) => t !== "");
    if (texts.length === 0) return { error: "type a text" };
    const t = op as "is" | "isnt" | "has" | "starts" | "in"; // the class offers only these here (opsFor)
    return { entry: t === "in" ? { col: -1, kind: "cond", op: t, texts, tname: side } : { col: -1, kind: "cond", op: t, text: texts[0], tname: side } };
  }
  if (op === "empty" || op === "full") return { entry: { col, kind: "cond", op } };
  if (op === "is" || op === "isnt" || op === "has" || op === "starts" || op === "in") {
    const texts = op === "in" ? splitTexts(d.v1) : [d.v1.trim()].filter((t) => t !== "");
    if (texts.length === 0) return { error: "type a text" };
    const levels = categoricalLevels(ds.data, col);
    if (levels && (op === "is" || op === "in")) {
      // A level set is used only where the column's type says category (kindFor); under an override the same test is a condition on the labels.
      const codes: number[] = [];
      for (const t of texts) {
        const at = levels.findIndex((l) => l.toLowerCase() === t.toLowerCase());
        if (at < 0) return { error: `no level named "${t}"` };
        if (!codes.includes(at)) codes.push(at);
      }
      if (kindFor(ds, col) !== "set") return { entry: op === "in" ? { col, kind: "cond", op, texts } : { col, kind: "cond", op, text: texts[0] } };
      return { entry: { col, kind: "set", values: codes.sort((a, b) => a - b) } };
    }
    if (levels && op === "isnt") {
      const bad = texts.find((t) => !levels.some((l) => l.toLowerCase() === t.toLowerCase()));
      if (bad !== undefined) return { error: `no level named "${bad}"` };
    }
    return { entry: op === "in" ? { col, kind: "cond", op, texts } : { col, kind: "cond", op, text: texts[0] } };
  }
  const a = readNumber(ds, col, d.v1);
  if ("error" in a) return a;
  // The old window's range is used only on a continuous column (kindFor); on a nominal one (a temperature column of 100, 200, 300 K)
  // the same test is written as a condition, which is used whatever the column's type. Both read the same.
  const range = kindFor(ds, col) === "range";
  if (op === "between") {
    const b = readNumber(ds, col, d.v2);
    if ("error" in b) return b;
    const [lo, hi] = [Math.min(a.value, b.value), Math.max(a.value, b.value)];
    return { entry: range ? { col, kind: "range", min: lo, max: hi } : { col, kind: "cond", op: "btw", a: lo, b: hi } };
  }
  switch (op) {
    case "=": return { entry: range ? { col, kind: "range", min: a.value, max: a.value } : { col, kind: "cond", op: "eq", a: a.value } };
    case ">=": return { entry: range ? { col, kind: "range", min: a.value } : { col, kind: "cond", op: "ge", a: a.value } };
    case "<=": return { entry: range ? { col, kind: "range", max: a.value } : { col, kind: "cond", op: "le", a: a.value } };
    case ">": return { entry: { col, kind: "cond", op: "gt", a: a.value } };
    case "<": return { entry: { col, kind: "cond", op: "lt", a: a.value } };
    default: return { entry: { col, kind: "cond", op: "ne", a: a.value } };
  }
}

const COND_OP: Record<NonNullable<ColumnFilter["op"]>, DraftOp> = { lt: "<", gt: ">", ne: "!=", ge: ">=", le: "<=", eq: "=", btw: "between", empty: "empty", full: "full", is: "is", isnt: "isnt", has: "has", starts: "starts", in: "in" };

export function columnName(ds: Dataset, col: number): string {
  const side = sidecarAt(ds, col);
  if (side !== undefined) return `${side} (text)`;
  return col < 0 ? String(ds.data.metadata?.["x_column_long"] || ds.data.metadata?.["x_column_name"] || "x") : (ds.data.labels[col] ?? `column ${col + 1}`);
}

function shown(ds: Dataset, col: number, v: number): string {
  const ct = columnTimeKind(ds, col);
  return ct ? formatTimeCell(v, ct) : String(v);
}

/** The draft that would write `f` again (what editing a chip opens), or null for an entry the editor cannot show. */
export function draftOf(ds: Dataset, f: ColumnFilter): FilterDraft | null {
  const col = f.tname !== undefined ? sidecarCol(ds, f.tname) : f.col;
  if (f.tname !== undefined && col === -1) return null; // the text column is gone: the chip says so (entryIssue)
  if (f.kind === "range") {
    const { min, max } = f;
    const lo = Number.isFinite(min) ? shown(ds, col, min as number) : "";
    const hi = Number.isFinite(max) ? shown(ds, col, max as number) : "";
    if (lo && hi) return { col, op: min === max ? "=" : "between", v1: lo, v2: hi };
    return lo ? { col, op: ">=", v1: lo, v2: "" } : hi ? { col, op: "<=", v1: hi, v2: "" } : null;
  }
  if (f.kind === "set") {
    const levels = categoricalLevels(ds.data, col);
    const names = (f.values ?? []).map((v) => levels?.[v] ?? String(v));
    return { col, op: names.length === 1 ? "is" : "in", v1: names.join(", "), v2: "" };
  }
  if (!f.op) return null;
  const op = COND_OP[f.op];
  if (f.op === "btw") return { col, op, v1: typeof f.a === "number" ? shown(ds, col, f.a) : "", v2: typeof f.b === "number" ? shown(ds, col, f.b) : "" };
  const v1 = f.op === "in" ? (f.texts ?? []).join(", ") : f.op === "is" || f.op === "isnt" || f.op === "has" || f.op === "starts" ? (f.text ?? "") : typeof f.a === "number" ? shown(ds, col, f.a) : "";
  return { col, op, v1, v2: "" };
}

/** The words of a chip: "Field ≥ 2", "group is one of lo, hi", "x is empty". */
export function chipText(ds: Dataset, f: ColumnFilter): string {
  const name = f.tname !== undefined ? `${f.tname} (text)` : columnName(ds, f.col);
  const d = draftOf(ds, f);
  if (!d) return `${name} (no limit)`;
  if (d.op === "between") return `${name} between ${d.v1} and ${d.v2}`;
  if (d.op === "empty" || d.op === "full") return `${name} ${OP_LABEL[d.op]}`;
  if (d.op === "has" || d.op === "starts" || d.op === "is" || d.op === "isnt" || d.op === "in") return `${name} ${OP_LABEL[d.op]} ${d.op === "in" ? d.v1 : `"${d.v1}"`}`;
  return `${name} ${OP_LABEL[d.op]} ${d.v1}`;
}
