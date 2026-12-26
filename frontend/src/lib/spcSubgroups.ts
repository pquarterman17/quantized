// Fixed-size SPC subgroups that survive missing data, exclusions and filters
// (SCIENTIFIC_CORRECTNESS_AND_GUI_FOLLOWUP_PLAN SC2). Pure: no store, no React.
//
// A rational subgroup is a batch the user sampled together, so WHICH ROWS form a
// subgroup is decided by the worksheet, never by which values happen to be usable.
// Rule "worksheet": boundaries are counted from the first row of the tool's row
// range (row 1 without one), every `size` rows. A blank cell, an excluded or
// filtered row, a row outside the selected or drawn rows only leaves a hole in its
// subgroup (sent as null; calc/spc_varying.py then works with the smaller n).
// Rule "usable": the older grouping, `size` consecutive usable values with the
// gaps closed up. It mixes batches, so it is only ever an explicit choice.
//
// Nothing is trimmed: a last, incomplete subgroup that holds a value is refused.

/** Where the rows a test reads sit in the worksheet. */
export interface TestRows {
  /** The worksheet row (0-based) of each data row, ascending. */
  ids: readonly number[];
  /** The tool's row window, 0-based inclusive: the row range, or the whole sheet. */
  from: number;
  to: number;
  /** The worksheet's dataset id. */
  sheet?: string;
}

export type SubgroupRows = "worksheet" | "usable";

export interface TracedSubgroup {
  /** The subgroup's own number (1-based), counted with the empty ones. */
  id: number;
  /** The worksheet rows (1-based) whose values it holds, e.g. "1, 3"; "" when empty. */
  rows: string;
  n: number;
}

/** How the subgroups came out when something in the window is not usable. */
export interface SubgroupTrace {
  /** "column": subgroups named by a column; only `emptyNames` is filled.
   *  "points": no subgroups, one point per usable row; only `pointRows` is filled. */
  rule: SubgroupRows | "column" | "points";
  /** Rule "points": the worksheet row (1-based) of each point. */
  pointRows?: number[];
  size: number;
  /** First worksheet row of subgroup 1 (1-based). */
  firstRow: number;
  /** Every subgroup, the empty ones included. */
  groups: TracedSubgroup[];
  /** Numbers of the subgroups with some, but not all, of their values. */
  short: number[];
  /** Numbers of the subgroups with no usable value (left off the chart). */
  empty: number[];
  /** The settings were saved before the rule was recorded, and the older grouping would have cut other subgroups. */
  regrouped?: true;
  /** Rule "column": the named subgroups whose values are all blank (left off). */
  emptyNames?: string[];
}

export interface FixedSubgroups {
  groups: (number | null)[][];
  /** Absent when every subgroup is full: nothing to report. */
  trace?: SubgroupTrace;
}

/** "1-3, 5" for [1, 2, 3, 5]; at most `max` pieces, then "…". */
export function numberRanges(xs: readonly number[], max = 8): string {
  const parts: string[] = [];
  for (let i = 0; i < xs.length; i++) {
    const a = xs[i];
    while (i + 1 < xs.length && xs[i + 1] === xs[i] + 1) i++;
    if (parts.length === max) return `${parts.join(", ")}, …`;
    parts.push(a === xs[i] ? String(a) : `${a}-${xs[i]}`);
  }
  return parts.join(", ");
}

/** No spread: a long sheet has more subgroups than a call takes arguments. */
const largest = (xs: readonly number[]): number => xs.reduce((a, n) => Math.max(a, n), 0);

const subgroups = (xs: readonly number[]): string => `subgroup${xs.length === 1 ? "" : "s"} ${numberRanges(xs)}`;

/** Cut `values` (one per data row, blanks as NaN) into subgroups of `size`, or say why not. */
export function fixedSubgroups(values: readonly number[], rows: TestRows, size: number, rule: SubgroupRows): FixedSubgroups | string {
  if (!Number.isInteger(size) || size < 2) return "Subgroup size must be a whole number of at least 2.";
  const used = values.flatMap((v, i) => (Number.isFinite(v) ? [{ v, row: rows.ids[i] }] : []));
  const describe = (id: number, own: typeof used): TracedSubgroup => ({ id, rows: numberRanges(own.map((u) => u.row + 1), Infinity), n: own.length });
  const base = { rule, size, firstRow: rows.from + 1 };
  if (rule === "usable") {
    if (used.length % size !== 0) {
      return `${used.length} usable rows do not divide into subgroups of ${size}; remove or add rows (nothing is trimmed for you).`;
    }
    const cut = Array.from({ length: used.length / size }, (_, i) => used.slice(i * size, (i + 1) * size));
    const gaps = used.some((u, i) => u.row !== rows.from + i);
    return { groups: cut.map((g) => g.map((u) => u.v)), ...(gaps ? { trace: { ...base, groups: cut.map((g, i) => describe(i + 1, g)), short: [], empty: [] } } : {}) };
  }
  const total = rows.to - rows.from + 1;
  const count = Math.ceil(total / size);
  const own: (typeof used)[] = Array.from({ length: count }, () => []);
  const groups = Array.from({ length: count }, () => Array<number | null>(size).fill(null));
  for (const u of used) {
    const at = u.row - rows.from;
    own[Math.floor(at / size)].push(u);
    groups[Math.floor(at / size)][at % size] = u.v;
  }
  if (total % size !== 0 && own[count - 1].length > 0) {
    return `Rows ${rows.from + 1}-${rows.to + 1} do not divide into subgroups of ${size}: subgroup ${count} would have only ${total % size} row${total % size === 1 ? "" : "s"}, ` +
      "and nothing is trimmed for you. Change the subgroup size or the row range, exclude those rows, or group consecutive usable rows.";
  }
  const short = own.flatMap((g, i) => (g.length > 0 && g.length < size ? [i + 1] : []));
  const empty = own.flatMap((g, i) => (g.length === 0 ? [i + 1] : []));
  if (short.length === 0 && empty.length === 0) return { groups };
  return { groups, trace: { ...base, groups: own.map((g, i) => describe(i + 1, g)), short, empty } };
}

/** Whether closing the gaps up would have cut other subgroups (an older release would do that on a rerun). */
export const gapsMoveSubgroups = (t: SubgroupTrace | undefined): boolean => t?.rule === "worksheet" && t.short.length > 0;

/** The subgroups that reached the chart, in chart order. */
export const plottedSubgroups = (t: SubgroupTrace): TracedSubgroup[] => t.groups.filter((g) => g.n > 0);

/** The trace of a subgroup column with wholly blank subgroups. */
export const emptyNamedTrace = (emptyNames: string[]): SubgroupTrace => ({ rule: "column", size: 0, firstRow: 1, groups: [], short: [], empty: [], emptyNames });

const listed = (names: readonly string[]): string => `${names.slice(0, 8).join(", ")}${names.length > 8 ? ", …" : ""}`;

/** For a chart of one point per row: the worksheet row of each point, or undefined when point i is row i.
 *  `columns` are the columns the chart reads; a row is used when all of them are finite. */
export function pointRowTrace(columns: readonly (readonly number[])[], rows: TestRows): SubgroupTrace | undefined {
  const n = Math.min(...columns.map((c) => c.length));
  const pointRows: number[] = [];
  for (let i = 0; i < n; i++) if (columns.every((c) => Number.isFinite(c[i]))) pointRows.push(rows.ids[i] + 1);
  if (pointRows.every((r, i) => r === i + 1)) return undefined;
  return { rule: "points", size: 0, firstRow: rows.from + 1, groups: [], short: [], empty: [], pointRows };
}

/** What the gaps did to the subgroups, in plain words (the panel's preview and the result say the same). */
export function subgroupNotes(t: SubgroupTrace): string[] {
  if (t.rule === "column") {
    const names = t.emptyNames ?? [];
    return names.length ? [`No usable value in subgroup${names.length === 1 ? "" : "s"} ${listed(names)}: left off.`] : [];
  }
  if (t.rule === "points") {
    const rows = t.pointRows ?? [];
    const why = rows.some((r, i) => i > 0 && r !== rows[i - 1] + 1)
      ? "; blank, excluded or filtered rows are skipped, and a moving range or running sum continues across the gap."
      : `: point 1 is worksheet row ${rows[0]}, and the points are consecutive rows from there.`;
    return [`Point numbers are not worksheet rows (see the worksheet row column)${why}`];
  }
  if (t.rule === "usable") {
    return [`Gaps are closed up: each subgroup holds ${t.size} consecutive usable rows, so it can mix rows from different batches.`];
  }
  const out = [`Subgroups of ${t.size} are counted from worksheet row ${t.firstRow}; blank, excluded or filtered rows leave a gap and move nothing.`];
  if (t.short.length) {
    const ns = t.groups.flatMap((g) => (g.n > 0 && g.n < t.size ? [g.n] : []));
    const lo = ns.reduce((a, n) => Math.min(a, n)), hi = largest(ns);
    out.push(`Fewer values in ${subgroups(t.short)} (n = ${lo === hi ? lo : `${lo} to ${hi}`}).`);
  }
  if (t.empty.length) out.push(`No usable value in ${subgroups(t.empty)}: left off.`);
  if (t.regrouped) out.push("The grouping changed since this setup was saved: it used to close the gaps up, so results differ from the saved ones.");
  return out;
}

/** Why grouped capability cannot run on these subgroups, with what to do; null when it can. `names` labels them (default: their numbers). */
export function capabilityRefusal(sizes: readonly number[], want: number | null, names?: readonly string[]): string | null {
  const target = want ?? largest(sizes);
  const odd = sizes.flatMap((n, i) => (n > 0 && n !== target ? [i] : []));
  if (odd.length === 0 && target >= 2) return null;
  const which = target < 2 ? "every subgroup has a single value"
    : `${names ? `${odd.length === 1 ? "subgroup" : "subgroups"} ${listed(odd.map((i) => names[i]))}` : subgroups(odd.map((i) => i + 1))} ${odd.length === 1 ? "has" : "have"} fewer`;
  return `Capability from subgroups needs one equal size of at least 2, and ${which}${target < 2 ? "" : ` than ${target} values`}. ` +
    "Fill in or exclude those whole subgroups, or turn off rational subgroups to use the moving range.";
}
