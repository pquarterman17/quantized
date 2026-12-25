// Transform safety analysis (audit P2.5 — "Warnings for duplicate keys, unit
// mismatch, or row loss"). One pure analyzer per combine/reshape operation:
// each takes the SAME inputs the operation itself takes and returns the plain-
// language warnings a user should see BEFORE the derived dataset is created.
//
// Pure (no React / store / fetch). The analyzers re-derive their counts from
// the inputs rather than instrumenting the transforms, so the transforms in
// `lib/worksheetTransforms.ts` / `lib/merge.ts` / `calc.aggregate` stay
// untouched and the counts can be unit-tested against hand-computed fixtures.
// Every count here is pinned to the transform's own semantics — where they
// could drift (join's first-row-wins, algebra's NaN-outside-B's-range), the
// tests run the transform too and check the row accounting adds up.
//
// A warning with `confirm: true` is a UNIT mismatch: the dialogs must not let
// it through on a plain "OK" — they ask for an explicit confirm naming it.

import { wholeColumn } from "./complexReshape";
import { typeNotes } from "./transformTypeNotes";
import type { DataStruct } from "./types";
import { joinKeyColumn, planCarriedText, type JoinKey, type JoinKeyMode, type JoinMode } from "./worksheetJoin";
import type { AggregateMode } from "./worksheetTransforms";

export type TransformWarningCode =
  | "duplicate-keys"
  | "blank-keys"
  | "unmatched-dropped"
  | "unmatched-blank"
  | "unit-mismatch"
  | "label-mismatch"
  | "out-of-range"
  | "missing-split-key"
  | "units-dropped"
  | "aggregated"
  | "rows-dropped"
  | "missing-columns"
  | "missing-rows"
  | "text-column-dropped"
  | "text-cells-dropped"
  // Resample / align (calc.resample_align, sent by the backend):
  | "duplicate-x"
  | "blank-values"
  | "blank-output"
  | "reordered"
  // Signal filters / Reduce XY (calc.signal_ops): always informational.
  | "sigop"
  // Clean data (lib/transformClean.ts): `clean` is informational.
  | "clean"
  | "dedupe-conflict"
  | "gaps-unfilled"
  // A SIMS element's filled rows (lib/measuredCut), left blank by a transform: informational.
  | "filled-blank";

export interface TransformWarning {
  code: TransformWarningCode;
  /** One plain sentence, shown verbatim in the review dialog and stamped into
   *  the derived dataset's metadata. */
  text: string;
  /** The row/cell/key count the sentence is about, when there is one. */
  count?: number;
  /** Affected column names. */
  columns?: string[];
  /** True for a unit mismatch — needs an explicit confirm, not a plain OK. */
  confirm?: boolean;
  /** True for an expected consequence the user already chose (a full join's
   *  blank cells, a transpose dropping units): recorded, never prompted for. */
  info?: boolean;
}

/** Display name of a `-1 = X, 0.. = channel` column (or a text column,
 *  named by itself). */
export function columnName(ds: DataStruct, key: JoinKey): string {
  if (typeof key === "string") return key;
  if (key < 0) return String(ds.metadata?.x_column_name ?? "") || "X";
  return ds.labels[key] || `column ${key + 1}`;
}

/** Unit of a `-1 = X, 0.. = channel` column ("" when unknown, and always for
 *  a text column). */
export function columnUnitOf(ds: DataStruct, key: JoinKey): string {
  if (typeof key === "string") return "";
  const raw = key < 0 ? ds.metadata?.x_column_unit : ds.units[key];
  return typeof raw === "string" ? raw.trim() : "";
}

/** Two units conflict only when BOTH are known and differ. An empty unit is
 *  "not recorded", not a different unit — flagging every unit-less column
 *  against a labelled one would bury the real mismatches. */
export function unitsConflict(a: string, b: string): boolean {
  return a !== "" && b !== "" && a !== b;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

const keyColumn = wholeColumn; // a complex cell missing in either part reads as blank, as the transform reads it

interface KeySide {
  rows: number;
  blank: number;
  duplicateRows: number;
  duplicateKeys: number;
  /** Distinct keys, first-appearance order (the join's own map). */
  keys: Set<string>;
}

/** Counts over the SAME match strings the join keys on
 *  (`lib/worksheetJoin.joinKeyColumn`), so the two agree on what one key is. */
function keySide(values: readonly (string | null)[]): KeySide {
  // levels-allowlist: a JOIN KEY's distinct values (for duplicate/unmatched
  // counts), not a categorical column's level set; order is never used.
  const keys = new Set<string>();
  const dupKeys = new Set<string>();
  let blank = 0;
  let duplicateRows = 0;
  for (const v of values) {
    if (v === null) { blank += 1; continue; }
    if (keys.has(v)) { duplicateRows += 1; dupKeys.add(v); } else keys.add(v);
  }
  return { rows: values.length, blank, duplicateRows, duplicateKeys: dupKeys.size, keys };
}

/** Warnings for `joinWorksheets(left, right, leftKey, rightKey, mode)`.
 *  Row accounting per side: every source row is either KEPT (first row of a
 *  key that survives the mode), a later duplicate of a kept key, blank-keyed,
 *  or unmatched-and-dropped by the mode. */
function analyzeJoinBase(
  left: DataStruct,
  right: DataStruct,
  leftKey: JoinKey,
  rightKey: JoinKey,
  mode: JoinMode,
  leftName: string,
  rightName: string,
  keyMode: JoinKeyMode = "text",
): TransformWarning[] {
  const out: TransformWarning[] = [];
  const lk = joinKeyColumn(left, leftKey, keyMode);
  const l = keySide(lk.keys);
  const r = keySide(joinKeyColumn(right, rightKey, keyMode).keys);
  const blankWord = lk.kind === "text" ? "blank" : "blank or non-numeric";
  const lCol = columnName(left, leftKey);
  const rCol = columnName(right, rightKey);
  const lUnit = columnUnitOf(left, leftKey);
  const rUnit = columnUnitOf(right, rightKey);
  if (lk.kind === "number" && unitsConflict(lUnit, rUnit)) {
    out.push({
      code: "unit-mismatch",
      text: `Key units differ: "${lCol}" is ${lUnit} in ${leftName} but "${rCol}" is ${rUnit} in ${rightName}. Keys are matched as raw numbers, so rows may pair up wrongly.`,
      columns: [lCol, rCol],
      confirm: true,
    });
  }
  for (const [side, name, col] of [[l, leftName, lCol], [r, rightName, rCol]] as const) {
    if (side.duplicateRows) {
      out.push({
        code: "duplicate-keys",
        text: `${name}: ${plural(side.duplicateRows, "row")} ${side.duplicateRows === 1 ? "repeats" : "repeat"} an earlier key (${plural(side.duplicateKeys, "duplicated key value")} in "${col}"); only the first row of each key is kept.`,
        count: side.duplicateRows,
        columns: [col],
      });
    }
    if (side.blank) {
      out.push({
        code: "blank-keys",
        text: `${name}: ${plural(side.blank, "row")} with a ${blankWord} "${col}" cannot match anything and ${side.blank === 1 ? "is" : "are"} dropped.`,
        count: side.blank,
        columns: [col],
      });
    }
  }
  const lOnly = [...l.keys].filter((k) => !r.keys.has(k)).length;
  const rOnly = [...r.keys].filter((k) => !l.keys.has(k)).length;
  const dropsLeft = mode === "inner" || mode === "right";
  const dropsRight = mode === "inner" || mode === "left";
  for (const [n, drops, name, other] of [
    [lOnly, dropsLeft, leftName, rightName],
    [rOnly, dropsRight, rightName, leftName],
  ] as const) {
    if (!n) continue;
    out.push(drops
      ? {
          code: "unmatched-dropped",
          text: `${name}: ${plural(n, "key value")} ${n === 1 ? "has" : "have"} no match in ${other}; ${n === 1 ? "its row is" : "their rows are"} dropped by the ${mode} join.`,
          count: n,
        }
      : {
          code: "unmatched-blank",
          info: true,
          text: `${name}: ${plural(n, "key value")} ${n === 1 ? "has" : "have"} no match in ${other}; ${other}'s columns stay blank there.`,
          count: n,
        });
  }
  // Finding 1: a non-key text sidecar column that could not be carried (its
  // L/R-suffixed name still collided with another carried column) is named
  // here rather than silently vanishing — the SAME plan `joinWorksheets`
  // itself carries out, so the two can never disagree on what got dropped.
  for (const d of planCarriedText(left, right, leftKey, rightKey).dropped) {
    const name = d.side === "left" ? leftName : rightName;
    out.push({
      code: "text-column-dropped",
      text: `${name}: its text column "${d.shortName}" could not be carried into the result — the name "${d.name}" is already used by another carried column.`,
      count: 1,
      columns: [d.shortName],
    });
  }
  return out;
}

/** Warnings for `stackWorksheet(ds, channels)`: stacking channels whose units
 *  differ writes them all into ONE Value column (units "mixed"). */
function analyzeStackBase(ds: DataStruct, channels: readonly number[]): TransformWarning[] {
  const picked = [...new Set(channels)].filter((c) => c >= 0 && c < ds.labels.length);
  const units = new Map<string, string[]>();
  for (const c of picked) {
    const u = columnUnitOf(ds, c);
    if (!u) continue;
    units.set(u, [...(units.get(u) ?? []), columnName(ds, c)]);
  }
  if (units.size < 2) return [];
  const parts = [...units].map(([u, cols]) => `${cols.join(", ")} in ${u}`);
  return [{
    code: "unit-mismatch",
    text: `Stacked channels have different units (${parts.join("; ")}); the single Value column will mix them.`,
    columns: [...units.values()].flat(),
    confirm: true,
  }];
}

/** Warnings for `unstackWorksheet(ds, key, category, value, aggregate)`. */
function analyzeUnstackBase(
  ds: DataStruct,
  key: number,
  category: JoinKey,
  value: number,
  aggregate: AggregateMode,
): TransformWarning[] {
  const out: TransformWarning[] = [];
  const keys = keyColumn(ds, key);
  const cats = joinKeyColumn(ds, category).keys; // text, or a finite number's string
  const vals = keyColumn(ds, value);
  const hits = new Map<string, number>();
  let dropped = 0;
  for (let i = 0; i < keys.length; i += 1) {
    if (!Number.isFinite(keys[i]) || cats[i] === null || !Number.isFinite(vals[i])) {
      dropped += 1;
      continue;
    }
    const cell = `${String(keys[i])}\u0000${cats[i]}`;
    hits.set(cell, (hits.get(cell) ?? 0) + 1);
  }
  if (dropped) {
    out.push({
      code: "rows-dropped",
      text: `${plural(dropped, "row")} with a blank key, category or value ${dropped === 1 ? "is" : "are"} dropped.`,
      count: dropped,
      columns: [columnName(ds, key), columnName(ds, category), columnName(ds, value)],
    });
  }
  let cells = 0;
  let merged = 0;
  for (const n of hits.values()) if (n > 1) { cells += 1; merged += n; }
  if (cells) {
    const rule = aggregate === "mean" ? "averaged" : `reduced to the ${aggregate} row`;
    out.push({
      code: "aggregated",
      text: `${plural(cells, "key/category cell")} ${cells === 1 ? "holds" : "hold"} several rows (${merged} rows in all); each is ${rule}.`,
      count: merged,
    });
  }
  return out;
}

/** Warnings for `transposeWorksheet(ds)`: per-column units cannot survive. */
function analyzeTransposeBase(ds: DataStruct): TransformWarning[] {
  const withUnits = ds.labels.map((_, c) => c).filter((c) => columnUnitOf(ds, c) !== "");
  if (!withUnits.length) return [];
  return [{
    code: "units-dropped",
    info: true,
    text: `${plural(withUnits.length, "column unit")} cannot be carried through a transpose; the original units are kept in provenance only.`,
    count: withUnits.length,
    columns: withUnits.map((c) => columnName(ds, c)),
  }];
}

/** Operations whose result is only meaningful when A and B share a Y unit
 *  (`calc.aggregate.dataset_algebra` labels A+B / A-B with A's unit). */
const SAME_UNIT_OPS = new Set(["A+B", "A-B", "(A-B)/(A+B)"]);

/** Warnings for `dataset_algebra(a, b, operation)` (B interpolated onto A's
 *  x, NaN outside B's range — `calc.resample._interp_column` with
 *  extrapolate=False over B's finite (x, y) pairs). */
export function analyzeAlgebra(
  a: DataStruct,
  b: DataStruct,
  operation: string,
  nameA: string,
  nameB: string,
  channelA = 0,
  channelB = 0,
): TransformWarning[] {
  const out: TransformWarning[] = [];
  const xa = columnUnitOf(a, -1);
  const xb = columnUnitOf(b, -1);
  if (unitsConflict(xa, xb)) {
    out.push({
      code: "unit-mismatch",
      text: `X units differ: ${nameA} is in ${xa} but ${nameB} is in ${xb}. B is interpolated onto A's x as raw numbers, so points pair up at the wrong x.`,
      columns: [columnName(a, -1), columnName(b, -1)],
      confirm: true,
    });
  }
  const ya = columnUnitOf(a, channelA);
  const yb = columnUnitOf(b, channelB);
  if (unitsConflict(ya, yb)) {
    const cols = [columnName(a, channelA), columnName(b, channelB)];
    // The unit label calc.aggregate.dataset_algebra writes for each op.
    const label =
      operation === "A*B" ? `${ya}²` : operation === "A/B" ? "ratio" : operation === "(A-B)/(A+B)" ? "asymmetry" : ya;
    out.push(SAME_UNIT_OPS.has(operation)
      ? {
          code: "unit-mismatch",
          text: `Y units differ: "${cols[0]}" is ${ya} but "${cols[1]}" is ${yb}; ${operation} of different units is not meaningful (the result is labelled "${label}").`,
          columns: cols,
          confirm: true,
        }
      : {
          code: "label-mismatch",
          text: `Y units differ ("${cols[0]}" is ${ya}, "${cols[1]}" is ${yb}); the result is labelled "${label}", which does not reflect ${yb}.`,
          columns: cols,
        });
  }
  // B's usable support: the DISTINCT x of its finite (x, y) pairs — the
  // backend (`calc.resample._sanitize_xy`) drops non-finite pairs and
  // averages repeated x into one point before interpolating, so two rows at
  // the same x are one point, not two.
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  // levels-allowlist: distinct interpolation abscissae, not category levels.
  const xs = new Set<number>();
  b.time.forEach((x, i) => {
    const y = b.values[i]?.[channelB];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    xs.add(x);
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  });
  const usable = xs.size;
  const n = a.time.length;
  if (usable < 2) {
    if (n) {
      out.push({
        code: "out-of-range",
        text: `${nameB} has ${plural(usable, "usable point")} — at least 2 are needed to interpolate, so every result row (${n}) is blank.`,
        count: n,
      });
    }
    return out;
  }
  let outside = 0;
  for (const x of a.time) if (!Number.isFinite(x) || x < lo || x > hi) outside += 1;
  if (outside) {
    out.push({
      code: "out-of-range",
      text: `${outside} of ${n} rows of ${nameA} lie outside ${nameB}'s x-range [${lo}, ${hi}] (or have a blank x) and come out blank.`,
      count: outside,
      columns: [columnName(a, -1)],
    });
  }
  return out;
}

/** Warnings for a split (`lib/datasetsplit.splitColumn`): rows whose split
 *  value is blank collect into the trailing "(other)" group. */
export function analyzeSplit(
  groups: readonly { value: number; rowIndexes: readonly number[] }[],
  column: string,
): TransformWarning[] {
  const other = groups.find((g) => Number.isNaN(g.value));
  const n = other?.rowIndexes.length ?? 0;
  if (!n) return [];
  return [{
    code: "missing-split-key",
    text: `${plural(n, "row")} ${n === 1 ? "has" : "have"} no value in "${column}" and ${n === 1 ? "goes" : "go"} to a separate "(other)" dataset.`,
    count: n,
    columns: [column],
  }];
}

/** The warnings worth stopping for (everything but `info`). */
export function actionable(warnings: readonly TransformWarning[]): TransformWarning[] {
  return warnings.filter((w) => !w.info);
}

/** True when any warning needs an explicit (named) confirm. */
export function needsConfirm(warnings: readonly TransformWarning[]): boolean {
  return warnings.some((w) => w.confirm);
}

/** One line per warning, for the review dialog body. */
export function warningsText(summary: string, warnings: readonly TransformWarning[]): string {
  return [summary, ...warnings.map((w) => `• ${w.text}`)].join("\n");
}

/** Stamp the analysis into the derived dataset's metadata, beside its
 *  `worksheet_transform` provenance. Always written — an empty list records
 *  "checked, nothing found", which is different from "never checked". Plain
 *  strings, so the Inspector's metadata card reads them as sentences. */
export function stampWarnings(
  data: DataStruct,
  operation: string,
  warnings: readonly TransformWarning[],
): DataStruct {
  return {
    ...data,
    metadata: {
      ...data.metadata,
      // Always THIS operation: a merge/split inherits the first input's
      // metadata, whose own `worksheet_transform` describes an older step.
      worksheet_transform: operation,
      transform_warnings: warnings.map((w) => w.text),
    },
  };
}

// The reshape analyzers also say what they do to Text and numbers columns and missing-value codes (lib/transformTypeNotes.ts).
export const analyzeJoin = (...a: Parameters<typeof analyzeJoinBase>): TransformWarning[] => [...analyzeJoinBase(...a), ...typeNotes(a[0]), ...typeNotes(a[1])];
export const analyzeStack = (...a: Parameters<typeof analyzeStackBase>): TransformWarning[] => [...analyzeStackBase(...a), ...typeNotes(a[0])];
export const analyzeUnstack = (...a: Parameters<typeof analyzeUnstackBase>): TransformWarning[] => [...analyzeUnstackBase(...a), ...typeNotes(a[0])];
export const analyzeTranspose = (...a: Parameters<typeof analyzeTransposeBase>): TransformWarning[] => [...analyzeTransposeBase(...a), ...typeNotes(a[0])];
