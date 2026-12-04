// The condition engine of the worksheet filter: ONE saved filter (`Dataset.filter`) read by the filter bar, the Data filter window,
// the plots, the fits and the statistics. A filter is a list of entries; each is the old window's predicate (`range`, `set`) or a
// condition (`cond`: not equal, strict bounds, empty, text tests); every entry may be switched off (`off`, kept in the file) and
// belongs to a group (`g`, default 0). A row is KEPT when some group keeps it; a group keeps a row when every entry in it that is
// switched on and applies passes. A group with no entry in use says nothing; a filter with no entry in use keeps every row.
//
// WHAT A CELL IS. A number is a finite value. Everything else - blank, +-Inf, a masked cell, a missing-value code, a text cell - is
// not a number, so every number test fails on it (the old filter did the same: `!=` too). A cell is EMPTY when it is not a number
// and holds no text; masked cells and missing-value codes count as empty because every analysis leaves them out. The text of a cell
// is its level label (a category column), or its text cell (a Text or Text and numbers column, lib/cellText.ts); text tests ignore
// case. A test that cannot apply (a number test on a category column, a text test on a column with no text at all) is left out and
// `entryIssue` says why: it must never silently empty the sheet.
//
// This module registers itself with lib/datafilter.ts (`setFilterEngine`) so that the plot path does not carry it: every path that
// can put such an entry on a sheet imports it first (the bar, the window, the project reader).

import { categoricalLevels, labelForCode } from "./categorical";
import { CELL_MASK_KEY } from "./cellMask";
import { slot } from "./filterEngineSlot";
import type { ColumnFilter, DataFilter, DataStruct } from "./types";

type Pass = (row: number) => boolean;

interface Cells {
  num: (row: number) => number;
  text: (row: number) => string | undefined;
  /** Does the column hold any text: a level table or a text cell. */
  texty: boolean;
  /** A level table: its integer codes are not numbers to compare. */
  levels: boolean;
}

function cellsOf(data: DataStruct, col: number): Cells {
  const levels = col >= 0 ? categoricalLevels(data, col) : null;
  const side = col >= 0 ? (data.metadata?.[CELL_MASK_KEY] as Record<string, unknown> | undefined)?.[col] : undefined;
  const texts = Array.isArray(side) ? (side as unknown[]) : null;
  const num = col < 0 ? (r: number) => data.time[r] : (r: number) => data.values[r]?.[col] ?? Number.NaN;
  const text = (r: number): string | undefined => {
    if (levels) return labelForCode(levels, num(r)) ?? undefined;
    const t = texts?.[r];
    return typeof t === "string" && t !== "" && !Number.isFinite(num(r)) ? t : undefined;
  };
  return { num, text, texty: !!levels || !!texts?.some((t) => typeof t === "string" && t !== ""), levels: !!levels };
}

const NUMBER_OPS = new Set(["lt", "gt", "ne"]);
const TEXT_OPS = new Set(["is", "has", "starts", "in"]);

/** Why `f` is not used on `data` (shown on its chip), or null when it applies. A range and a set are never inert here: the old
 *  window's own rule for them (`applicableFilter`) already ran. */
export function entryIssue(f: ColumnFilter, data: DataStruct): string | null {
  if (f.kind !== "cond") return null;
  if (f.col >= 0 && f.col >= data.labels.length) return "the column is gone";
  const c = cellsOf(data, f.col);
  if (f.op && NUMBER_OPS.has(f.op) && c.levels) return "the column is a category now: a number test does not apply";
  if (f.op && TEXT_OPS.has(f.op) && !c.texty) return "the column holds no text: a text test does not apply";
  return null;
}

function compile(f: ColumnFilter, data: DataStruct): Pass | null {
  if (f.off || entryIssue(f, data)) return null;
  const c = cellsOf(data, f.col);
  const { num, text } = c;
  if (f.kind === "range") {
    const lo = Number.isFinite(f.min) ? (f.min as number) : -Infinity;
    const hi = Number.isFinite(f.max) ? (f.max as number) : Infinity;
    if (lo === -Infinity && hi === Infinity) return null;
    return (r) => {
      const v = num(r);
      return Number.isFinite(v) && v >= lo && v <= hi;
    };
  }
  if (f.kind === "set") {
    // levels-allowlist: the codes the filter itself lists, not the levels of a column
    const set = new Set(f.values ?? []);
    return set.size ? (r) => set.has(num(r)) : null;
  }
  const a = f.a as number;
  switch (f.op) {
    case "lt": return Number.isFinite(a) ? (r) => num(r) < a : null; // NaN compares false; +-Inf is blank: the next lines say so
    case "gt": return Number.isFinite(a) ? (r) => num(r) > a : null;
    case "ne": return Number.isFinite(a) ? (r) => Number.isFinite(num(r)) && num(r) !== a : null;
    case "empty": return (r) => !Number.isFinite(num(r)) && text(r) === undefined;
    case "full": return (r) => Number.isFinite(num(r)) || text(r) !== undefined;
    case "is": case "has": case "starts": {
      const q = (f.text ?? "").toLowerCase();
      if (q === "") return null;
      const test = f.op === "is" ? (t: string) => t === q : f.op === "has" ? (t: string) => t.includes(q) : (t: string) => t.startsWith(q);
      return (r) => {
        const t = text(r);
        return t !== undefined && test(t.toLowerCase());
      };
    }
    case "in": {
      // levels-allowlist: the texts the filter itself lists, not the levels of a column
      const set = new Set((f.texts ?? []).map((t) => t.toLowerCase()));
      return set.size ? (r) => { const t = text(r); return t !== undefined && set.has(t.toLowerCase()); } : null;
    }
    default: return null;
  }
}

// `lt` / `gt` above compare a +-Inf cell as a number; the old filter and every analysis read it as blank, so the strict bounds do too.
const finite = (p: Pass | null, num: (r: number) => number): Pass | null => (p ? (r) => Number.isFinite(num(r)) && p(r) : null);

/** The row of `filter` as groups of compiled tests; entries that are off or inert are left out. */
function groupsOf(filter: DataFilter, data: DataStruct): Pass[][] {
  const groups = new Map<number, Pass[]>();
  for (const f of filter) {
    let p = compile(f, data);
    if (p && f.kind === "cond" && (f.op === "lt" || f.op === "gt")) p = finite(p, cellsOf(data, f.col).num);
    if (!p) continue;
    const g = Number.isInteger(f.g) ? (f.g as number) : 0;
    (groups.get(g) ?? groups.set(g, []).get(g)!).push(p);
  }
  return [...groups.values()];
}

/** The rows of `data` that `filter` drops. Empty when no entry is in use. */
export function failingRows(filter: DataFilter, data: DataStruct): Set<number> {
  const out = new Set<number>();
  const groups = groupsOf(filter, data);
  if (groups.length === 0) return out;
  const n = data.time.length;
  if (groups.length === 1) {
    const g = groups[0];
    for (let r = 0; r < n; r++) {
      for (let i = 0; i < g.length; i++) {
        if (!g[i](r)) {
          out.add(r);
          break;
        }
      }
    }
    return out;
  }
  for (let r = 0; r < n; r++) {
    let keep = false;
    for (let k = 0; k < groups.length && !keep; k++) keep = groups[k].every((p) => p(r));
    if (!keep) out.add(r);
  }
  return out;
}

slot.engine = failingRows;
