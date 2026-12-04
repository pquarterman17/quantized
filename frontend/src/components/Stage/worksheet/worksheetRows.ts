import { columnTimeKind } from "../../../lib/columnKind";
import { AUTO, DEFAULT_PATTERN, SAMPLE_INSTANT, type ColumnTime, formatTimeCell } from "../../../lib/columnTime";
import { parseTimeCell } from "../../../lib/columnTimeParse";
import { excludedSet } from "../../../lib/rowstate";
import type { Dataset } from "../../../lib/types";
import { textColumnRowCount, worksheetTextColumns } from "./textColumns";

export interface WorksheetRowRules {
  filterCol: string;
  filterOp: string;
  filterV1: string;
  filterV2: string;
  sort: { col: number; dir: 1 | -1 } | null;
}

function passes(v: number | undefined, op: string, a: number, b: number): boolean {
  if (v == null || !Number.isFinite(v)) return false;
  switch (op) {
    case ">": return v > a;
    case ">=": return v >= a;
    case "<": return v < a;
    case "<=": return v <= a;
    case "==": return v === a;
    case "!=": return v !== a;
    case "between": return v >= a && v <= b;
    default: return true;
  }
}

/** The rows the local filter keeps (all rows when it is off). Depends only on
 * the data and the filter rules, so callers can memoise on exactly those. */
export function visibleWorksheetRows(
  data: Dataset["data"],
  pending: Dataset["pending"],
  rules: Omit<WorksheetRowRules, "sort">,
  columnProps?: Dataset["columnProps"],
): number[] {
  const textRows = textColumnRowCount(worksheetTextColumns(data, pending));
  const all = Array.from({ length: Math.max(data.time.length, textRows) }, (_, i) => i);
  if (rules.filterCol === "") return all;
  const col = Number(rules.filterCol);
  const ct = filterTime(columnTimeKind({ data, columnProps }, col));
  // In a date, time, month or weekday column the value is read as one (a text that cannot be read keeps the filter off: the bar says why).
  const number = (value: string) => {
    if (value.trim() === "") return Number.NaN;
    if (!ct) return Number(value);
    const r = parseTimeCell(value, ct);
    return "value" in r ? r.value : Number.NaN;
  };
  const a = number(rules.filterV1);
  const b = number(rules.filterV2);
  if (Number.isNaN(a) || (rules.filterOp === "between" && Number.isNaN(b))) return all;
  return all.filter((row) => passes(col < 0 ? data.time[row] : data.values[row]?.[col], rules.filterOp, a, b));
}

/** The pattern a filter value is read in: a flagged column (`auto`) reads ISO, like typing does. */
function filterTime(ct: ColumnTime | null): ColumnTime | null {
  return ct && ct.pattern === AUTO ? { kind: ct.kind, pattern: ct.kind === "date" ? "YYYY-MM-DD" : DEFAULT_PATTERN[ct.kind] } : ct;
}

/** For the filter bar: what to type in a date, time, month or weekday column, and why the typed value filters nothing. */
export function filterTimeHint(ds: Dataset, rules: Omit<WorksheetRowRules, "sort">): { example: string; note: string | null } | undefined {
  if (rules.filterCol === "") return undefined;
  const ct = filterTime(columnTimeKind(ds, Number(rules.filterCol)));
  if (!ct) return undefined;
  const example = ct.kind === "date" ? formatTimeCell(SAMPLE_INSTANT, ct) : ct.kind === "time" ? "15:04" : ct.kind === "month" ? "Mar" : "Tue";
  const bad = (text: string): string | null => {
    const r = text.trim() === "" ? null : parseTimeCell(text, ct);
    return r && "error" in r ? `"${text}": ${r.error}` : null;
  };
  return { example, note: bad(rules.filterV1) ?? (rules.filterOp === "between" ? bad(rules.filterV2) : null) };
}

/** A total order over extracted sort keys (NaN = blank): blanks last in either
 * direction, so cmp(a, b) === -cmp(b, a) for every pair. The old comparator
 * answered 1 for blank-vs-blank both ways, which leaves the order up to the
 * engine's sort internals. */
export function compareSortKeys(a: number, b: number, dir: 1 | -1): number {
  const blankA = Number.isNaN(a);
  const blankB = Number.isNaN(b);
  if (blankA || blankB) return blankA === blankB ? 0 : blankA ? 1 : -1;
  return a < b ? -dir : a > b ? dir : 0;
}

/** `visible` in sort order. Each row's key is read from the row-major grid
 * ONCE into a typed array and an index array is sorted against it: the old
 * comparator re-read both keys per comparison (O(n log n) grid reads). Ties
 * keep row order in both directions. */
export function sortWorksheetRows(
  visible: number[],
  data: Dataset["data"],
  sort: WorksheetRowRules["sort"],
): number[] {
  if (!sort) return visible;
  const { col, dir } = sort;
  const keys = new Float64Array(visible.length);
  for (let i = 0; i < visible.length; i++) {
    const v = col < 0 ? data.time[visible[i]] : data.values[visible[i]]?.[col];
    keys[i] = v != null && Number.isFinite(v) ? v : Number.NaN; // ±Inf sorts as blank, as before
  }
  const idx = Uint32Array.from({ length: visible.length }, (_, i) => i);
  idx.sort((i, j) => compareSortKeys(keys[i], keys[j], dir) || i - j);
  return Array.from(idx, (i) => visible[i]);
}

/** `visible` minus the excluded rows (the stats/extract set). */
export function analysisWorksheetRows(visible: number[], excluded: ReadonlySet<number>): number[] {
  return excluded.size ? visible.filter((row) => !excluded.has(row)) : visible;
}

/** Rebuild the worksheet's filter/sort/exclusion view over a newly resolved
 * full Origin book. This must not reuse indices calculated from a sampled
 * preview: those indices describe preview positions, not source rows. */
export function resolveWorksheetRows(source: Dataset, rules: WorksheetRowRules) {
  const visible = visibleWorksheetRows(source.data, source.pending, rules, source.columnProps);
  // Built ONCE: rebuilding it per row was O(rows × excluded).
  const analysis = analysisWorksheetRows(visible, excludedSet(source));
  return { visible, analysis, ordered: sortWorksheetRows(visible, source.data, rules.sort) };
}

export { resolvedSourceRow } from "../../../lib/sourceRow"; // moved to lib/ (plan item 24 reads it too)
