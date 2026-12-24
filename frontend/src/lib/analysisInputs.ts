// One input contract for single-run analysis tools (ANALYSIS_CAPABILITY_ROADMAP,
// "Selection semantics differ by tool"). Tools used to answer "which rows of
// which worksheet, against which columns?" each in their own way; this module
// answers it once and says the answer in one line.
//
// PRECEDENCE (one rule, every tool):
//   dataset  = the tool's shared AnalysisSelection item (an Analysis Center,
//              worksheet or rerun handoff, or the live plot capture) when the
//              tool consumes one, else the active worksheet. A handoff that
//              names a deleted worksheet REFUSES; it never falls back to
//              whatever happens to be active. Only the live plot capture
//              ("tool-default", re-seeded on the next render) follows the
//              active worksheet, because that is what it captures.
//   columns  = an explicit in-tool pick, else the selection item's roles.
//   rows     = the row policy's base (analysis view, or the full worksheet),
//              then narrowed by the selection's explicit rows and X range
//              when the policy says so.
//
// ROW POLICY is explicit per tool and always printed in the summary, so tools
// that disagree today (Signal Processing keeps excluded rows; the statistics
// tools drop them; Curve fit also narrows to selected rows and the fit range)
// keep their behaviour and say so instead of silently converging.
//
// Fail closed: no worksheet, a deleted worksheet or column, no response
// column, an empty explicit row selection, zero remaining rows, or a lazy
// Origin preview (its rows are a downsample, never the real data) each return
// a refusal with a reason instead of inputs. A lazy preview whose full load
// FAILED is a distinct refusal ("load-failed", set by useAnalysisInputs, which
// can see the load state; this module stays pure) so the line says why it will
// not clear on its own. Pure: no store, no React.

import type { AnalysisRangeSelection, AnalysisSelectionItem } from "./analysisSelection";
import { figureSeedErrorBindings } from "./errorRoles";
import { sliceDataStruct } from "./datasetsplit";
import { magXAxis } from "./magDataKind";
import type { CurveRowsInput, CurveSpan } from "./curveRows";
import { analysisCurveRowsGate } from "./curveRowsGate";
import { curvePointRows } from "./measuredRows";
import { rowRangeLabel, rowRangeRefusal, type RowRange } from "./rowRange";
import { analysisView, excludedSet, filteredOutSet } from "./rowstate";
import { xUnitOf } from "./transformResample";
import type { Dataset, DataStruct } from "./types";

export interface AnalysisRowPolicy {
  /** "drop": manual exclusions and Data Filter rows are left out (the analysis
   *  view). "keep": every worksheet row is used. */
  exclusions: "drop" | "keep";
  /** "narrow": the selection's explicit rows restrict the input. "ignore": the
   *  tool does not read the row selection (it may write it, e.g. brushing). */
  selectedRows: "narrow" | "ignore";
  /** "narrow": the selection's X range restricts the input. */
  range: "narrow" | "ignore";
  /** "narrow": the selection's contiguous row range (lib/rowRange) restricts
   *  the input, before everything else. "ignore": the tool keeps its own. */
  rowRange: "narrow" | "ignore";
  /** True when the selected rows narrow the input only once the user takes them in the tool's range section. */
  offered?: boolean;
}

export const ROW_POLICY = {
  /** Statistics tools: the analysis view, nothing else. */
  analysisView: { exclusions: "drop", selectedRows: "ignore", range: "ignore", rowRange: "narrow" },
  /** Plot-driven tools (Curve fit, Peaks, batch runs): the analysis view, then
   *  the selected rows and the X range. */
  selection: { exclusions: "drop", selectedRows: "narrow", range: "narrow", rowRange: "narrow" },
  /** Signal Processing: every row of the worksheet. */
  fullWorksheet: { exclusions: "keep", selectedRows: "ignore", range: "ignore", rowRange: "ignore" },
  /** A statistics-style tool whose own data path does not read a row range
   *  (Pie, Ternary): the analysis view, and its line says a range is not applied. */
  analysisViewAllRows: { exclusions: "drop", selectedRows: "ignore", range: "ignore", rowRange: "ignore" },
  /** A statistics tool with its own subset range (no X role): the analysis view, then the tool's row range and the
   *  selected rows it was offered. */
  analysisSubset: { exclusions: "drop", selectedRows: "narrow", range: "ignore", rowRange: "narrow", offered: true },
  /** The same for a statistics tool with an X range on ONE column of its own choosing (Fit model's continuous
   *  predictor): the X window narrows too, read on the request's `xKey`. */
  analysisSubsetX: { exclusions: "drop", selectedRows: "narrow", range: "narrow", rowRange: "narrow", offered: true },
} as const satisfies Record<string, AnalysisRowPolicy>;

export interface AnalysisInputRequest {
  datasets: readonly Dataset[];
  activeId: string | null;
  /** The tool's shared-selection item, when the tool consumes one. */
  selection?: AnalysisSelectionItem | null;
  /** The row range set on this worksheet in the shared analysis selection, for
   *  a tool that consumes no selection item of its own (the statistics tools).
   *  The selection item's own range wins. Ignored under a `rowRange: "ignore"`
   *  policy. */
  rowRange?: RowRange | null;
  /** The same for the tool's selected rows, under a `selectedRows: "narrow"` policy. */
  rowIds?: readonly number[] | null;
  /** The X window of a tool that consumes no selection item (the statistics tools with an X range on a chosen
   *  column), read on `xKey`, under a `range: "narrow"` policy. The selection item's own range wins. */
  range?: AnalysisRangeSelection | null;
  /** True when `selection` is the live plot capture ("tool-default"): a
   *  missing worksheet then means "re-seeding", so the active one is used. */
  followActive?: boolean;
  /** Explicit in-tool X pick (null = the X/time column). Undefined = no pick. */
  xKey?: number | null;
  /** Explicit in-tool response picks (-1 = the X/time column). Undefined = no pick. */
  yKeys?: readonly number[];
  /** True for a tool with no X axis at all (Multivariate, Stats tests,
   *  Distribution...): the summary line omits "X:". Does not change which rows
   *  or columns are resolved. */
  noX?: boolean;
  /** The rows the FOCUSED plot gives each response curve (lib/curveRows.ts, THE resolver of which rows a curve draws): a fit or
   *  statistic on a limited curve reads exactly the rows drawn. Every production caller passes it (`architecture.test.ts` scans for it): `null` only where no plot is
   *  read (a recorded result's replay, a tool that makes a new worksheet from the whole one). Ignored under a `rowRange: "ignore"`
   *  policy (the line says so). */
  curveRows?: CurveRowsInput;
  /** False = the lean path: skip the excluded / filtered-out recount (an
   *  O(rows) pass plus two Sets) for a caller that never prints it, such as a
   *  per-render memo. The rows, columns and refusals are identical; the result
   *  then says `countsKnown: false` and `analysisRowPolicyNote` refuses to
   *  state counts it does not have. Default true. */
  counts?: boolean;
  policy: AnalysisRowPolicy;
}

export type AnalysisInputRefusal =
  | "no-dataset" | "missing-dataset" | "pending" | "load-failed" | "missing-column" | "no-response" | "no-rows";

interface Common {
  policy: AnalysisRowPolicy;
  /** Where the dataset came from under the precedence rule. */
  datasetSource: "selection" | "active";
}

export interface AnalysisInputsResolved extends Common {
  ok: true;
  dataset: Dataset;
  /** The exact rows the tool analyses (same reference as analysisData when
   *  the policy is the plain analysis view). */
  data: DataStruct;
  xKey: number | null;
  /** False when the tool declared it has no X (the summary omits it). */
  hasX: boolean;
  yKeys: number[];
  columnSource: "tool" | "selection";
  /** Original worksheet rows behind `data`, ascending. */
  rowIds: number[];
  range: AnalysisRangeSelection | null;
  rowCount: number;
  totalRows: number;
  /** Rows the policy's base view keeps (before selected rows / range), ascending:
   *  the analysis view's rows, or every row for a "keep" policy. */
  viewRowIds: number[];
  /** False on the lean path (`counts: false`): the two counts below are 0 and
   *  mean "not computed", never "none". */
  countsKnown: boolean;
  excludedCount: number;
  /** Rows dropped by the Data Filter that are not also manually excluded. */
  filteredCount: number;
  /** True when explicit selected rows narrowed the input. */
  rowsNarrowed: boolean;
  /** The row range that limited the input (positions, lib/rowRange), or null. */
  rowRange: RowRange | null;
  /** A row range set on this worksheet that the tool's policy does not apply
   *  (`rowRange: "ignore"`), so the line can say it is not applied. */
  rowRangeIgnored: RowRange | null;
  /** The rows the plot gives the response curve(s), when it limits them and the policy applies a range; else null. */
  curveRows: CurveSpan | null;
  /** The same, for a policy that reads every row (the line says the curve's rows are not applied). */
  curveRowsIgnored: CurveSpan | null;
  /** True when the response is a SIMS element with its own depths and only its measured rows are read (lib/measuredRows). */
  measuredOnly: boolean;
  /** Rows inside the range window (all of them, dropped or not); 0 when no range. */
  rangeRows: number;
  /** Of those, manually excluded / dropped only by the Data Filter. Both 0 on
   *  the lean path (`countsKnown` false) or without a range. */
  excludedInRange: number;
  filteredInRange: number;
}

export interface AnalysisInputsRefused extends Common {
  ok: false;
  code: AnalysisInputRefusal;
  reason: string;
  dataset: Dataset | null;
}

export type AnalysisInputs = AnalysisInputsResolved | AnalysisInputsRefused;

/** The precedence rule's dataset half, shared with tools whose data path is
 *  not yet resolver-driven: a selection item wins (a deleted handoff worksheet
 *  -> null, never the active one); without one, the active worksheet. */
export function analysisTargetDataset(
  datasets: readonly Dataset[],
  activeId: string | null,
  selection: AnalysisSelectionItem | null | undefined,
  followActive = false,
): Dataset | null {
  const find = (id: string | null) => id == null ? null : datasets.find((dataset) => dataset.id === id) ?? null;
  if (!selection) return find(activeId);
  return find(selection.datasetId) ?? (followActive ? find(activeId) : null);
}

/** Manually excluded rows, and Data Filter rows not also excluded. */
export function rowStateCounts(dataset: Dataset, within?: RowRange): { excludedCount: number; filteredCount: number } {
  const n = dataset.data.time.length;
  const excluded = excludedSet(dataset);
  const inside = (row: number) => !within || (row >= within.from && row <= within.to);
  return {
    excludedCount: [...excluded].filter((row) => row >= 0 && row < n && inside(row)).length,
    filteredCount: [...filteredOutSet(dataset)].filter((row) => !excluded.has(row) && inside(row)).length,
  };
}

const allRows = (n: number): number[] => Array.from({ length: n }, (_value, index) => index);

export function resolveAnalysisInputs(request: AnalysisInputRequest): AnalysisInputs {
  const { policy } = request;
  let datasetSource: Common["datasetSource"] = request.selection ? "selection" : "active";
  const refuse = (code: AnalysisInputRefusal, reason: string, dataset: Dataset | null = null): AnalysisInputsRefused =>
    ({ ok: false, code, reason, dataset, policy, datasetSource });
  const dataset = analysisTargetDataset(request.datasets, request.activeId, request.selection, request.followActive);
  if (!dataset) {
    return request.selection
      ? refuse("missing-dataset", "The selected worksheet is no longer available.")
      : refuse("no-dataset", "No worksheet is selected.");
  }
  // A followed-active fallback must not apply another worksheet's roles/rows.
  const selection = request.selection && request.selection.datasetId === dataset.id ? request.selection : null;
  datasetSource = selection ? "selection" : "active";
  if (dataset.pending) {
    return refuse("pending", "The full worksheet is still loading; its preview rows are not analysed.", dataset);
  }
  const width = dataset.data.labels.length;
  const live = (column: number) => Number.isInteger(column) && column >= -1 && column < width;
  const columnSource = request.yKeys !== undefined || request.xKey !== undefined ? "tool" : "selection";
  const rawX = request.xKey !== undefined ? request.xKey : selection?.xKey ?? null;
  const xKey = rawX === -1 ? null : rawX;
  const yKeys = [...(request.yKeys ?? selection?.yKeys ?? [])];
  if (xKey !== null && !live(xKey)) return refuse("missing-column", "The selected X column no longer exists.", dataset);
  if (yKeys.length === 0) return refuse("no-response", "No response column is selected.", dataset);
  if (yKeys.some((key) => !live(key))) return refuse("missing-column", "A selected response column no longer exists.", dataset);

  const n = dataset.data.time.length;
  const setRange = selection?.rowRange ?? request.rowRange ?? null;
  const rowRange = policy.rowRange === "narrow" ? setRange : null;
  const rangeWhy = rowRange ? rowRangeRefusal(rowRange, n) : null;
  if (rowRange && rangeWhy) return refuse("no-rows", rangeWhy, dataset);
  const curve = analysisCurveRowsGate(request.curveRows, dataset.id, yKeys, n);
  if (curve.refusal && policy.rowRange === "narrow") return refuse("no-rows", curve.refusal, dataset);
  const view = policy.exclusions === "drop" ? analysisView(dataset) : { data: dataset.data, rowIds: null };
  const viewData = view.data ?? dataset.data;
  const viewRows = view.rowIds ?? allRows(n);
  // The range narrows first, to the view's rows inside the window (section 2
  // of ROW_RANGE_CONTRACT); `viewRowIds` stays the whole view, whose positions
  // are what fits record as `analysisRows`.
  const curveSpan = policy.rowRange === "narrow" ? curve.span : null;
  // A SIMS element with its own depths is a curve through its measured rows only, as the plot draws it and the SIMS window measures
  // it: the rows filled between them (or blank outside its range) are not its points (lib/measuredRows.curvePointRows).
  // This is not a user row range, so it holds under EVERY row policy ("ignore" only says the tool keeps its own range).
  const points = curvePointRows(dataset.data, [xKey, ...yKeys]);
  if (points.refusal) return refuse("no-rows", points.refusal, dataset);
  const own = points.mask;
  const windowAt = rowRange || curveSpan || own
    ? viewRows.flatMap((row, index) => (!rowRange || (row >= rowRange.from && row <= rowRange.to)) && (!curveSpan || curveSpan.has(row)) && (!own || own[row]) ? [index] : [])
    : null;
  const baseData = windowAt ? sliceDataStruct(viewData, windowAt) : viewData;
  const baseRows = windowAt ? windowAt.map((index) => viewRows[index]) : viewRows;
  const pickedRows = policy.selectedRows === "narrow" ? selection?.rowIds ?? request.rowIds ?? null : null;
  if (pickedRows !== null && pickedRows.length === 0) {
    return refuse("no-rows", "The row selection is empty, so there is nothing to analyse.", dataset);
  }
  const range = policy.range === "narrow" ? selection?.range ?? request.range ?? null : null;
  let data = baseData;
  let rowIds = baseRows;
  if (pickedRows !== null || range !== null) {
    const wanted = pickedRows === null ? null : new Set(pickedRows);
    const x = xKey === null ? baseData.time : baseData.values.map((row) => row[xKey]);
    const keep: number[] = [];
    baseRows.forEach((row, index) => {
      if (wanted && !wanted.has(row)) return;
      if (range && (!Number.isFinite(x[index]) || x[index] < range.lo || x[index] > range.hi)) return;
      keep.push(index);
    });
    data = sliceDataStruct(baseData, keep);
    rowIds = keep.map((index) => baseRows[index]);
  }
  if (rowIds.length === 0) return refuse("no-rows", "No rows remain after exclusions, filters, selected rows and range.", dataset);
  const countsKnown = request.counts !== false;
  const { excludedCount, filteredCount } = countsKnown ? rowStateCounts(dataset) : { excludedCount: 0, filteredCount: 0 };
  const inRange = countsKnown && rowRange ? rowStateCounts(dataset, rowRange) : { excludedCount: 0, filteredCount: 0 };
  return {
    ok: true, policy, datasetSource, dataset, data, xKey, hasX: !request.noX, yKeys, columnSource, rowIds, range,
    rowCount: rowIds.length, totalRows: n, viewRowIds: viewRows, countsKnown, excludedCount, filteredCount, rowsNarrowed: pickedRows !== null,
    rowRange, rowRangeIgnored: policy.rowRange === "ignore" && setRange && setRange.was === undefined ? setRange : null,
    curveRows: curveSpan, curveRowsIgnored: policy.rowRange === "ignore" ? curve.span : null, measuredOnly: own !== null,
    rangeRows: rowRange ? rowRange.to - rowRange.from + 1 : 0,
    excludedInRange: inRange.excludedCount, filteredInRange: inRange.filteredCount,
  };
}

/** The resolved rows as one (x, y) pair: x is the resolved X column (the
 *  time/X column when `xKey` is null), y the `yIndex`-th resolved response.
 *  Tools that read one channel against one X take their arrays from here, so
 *  the rows they analyse are exactly the resolver's `data` (never a re-read of
 *  the worksheet). */
export function analysisSeries(
  inputs: AnalysisInputsResolved, yIndex = 0,
): { x: number[]; y: number[]; yKey: number } {
  const { data, xKey, yKeys } = inputs;
  const yKey = yKeys[yIndex];
  return {
    x: xKey === null ? data.time : data.values.map((row) => row[xKey]),
    y: data.values.map((row) => row[yKey]),
    yKey,
  };
}

function withUnit(label: string, unit: string | undefined): string {
  return unit ? `${label} (${unit})` : label;
}

export function analysisColumnName(dataset: Dataset, key: number | null): string {
  if (key === null || key < 0) {
    const axis = magXAxis(dataset.data, null);
    const metaLabel = typeof dataset.data.metadata.xLabel === "string" ? dataset.data.metadata.xLabel : "";
    return withUnit(axis.label.trim() || metaLabel.trim() || "X", xUnitOf(dataset.data) || axis.unit.trim());
  }
  return withUnit(dataset.data.labels[key] || `Column ${key + 1}`, dataset.data.units[key]);
}

const fmt = (value: number) => Number(value.toPrecision(5)).toString();

/** "Input: <sheet> · X: … · Y: … · N of M rows · X 1–5", or the refusal. */
export function analysisInputSummary(inputs: AnalysisInputs, heading = "Input"): string {
  if (!inputs.ok) return `${heading}: ${inputs.dataset?.name ?? "none"} · ${inputs.reason}`;
  const { dataset } = inputs;
  const parts = [`${heading}: ${dataset.name}`];
  if (inputs.hasX) parts.push(`X: ${analysisColumnName(dataset, inputs.xKey)}`);
  // A selected column that is another one's Y error column is named as the error ("Y: y · error: y_err"), not as a second response.
  const errCols = new Set(figureSeedErrorBindings(dataset).filter((b) => b.axis === "y").map((b) => b.channel));
  const errKeys = inputs.yKeys.filter((key) => errCols.has(key));
  const respKeys = inputs.yKeys.filter((key) => !errCols.has(key));
  const names = (keys: readonly number[]) => keys.map((key) => analysisColumnName(dataset, key)).join(", ");
  if (respKeys.length === 0 || errKeys.length === 0) parts.push(`Y: ${names(inputs.yKeys)}`);
  else parts.push(`Y: ${names(respKeys)}`, `error: ${names(errKeys)}`);
  if (inputs.curveRows) parts.push(`curve ${inputs.curveRows.label}`); // the rows the plot draws for the response curve (lib/curveRows.ts)
  if (inputs.measuredOnly) parts.push("measured depths only"); // a SIMS element's own points (lib/measuredRows.ts)
  if (inputs.rowRange) {
    // "rows 21-44 · 21 of 24 rows (3 excluded)": the window is the denominator.
    const dropped = [inputs.excludedInRange && `${inputs.excludedInRange} excluded`, inputs.filteredInRange && `${inputs.filteredInRange} filtered out`].filter(Boolean);
    parts.push(rowRangeLabel(inputs.rowRange), `${inputs.rowCount.toLocaleString()} of ${inputs.rangeRows.toLocaleString()} rows${inputs.countsKnown && dropped.length ? ` (${dropped.join(", ")})` : ""}`);
  } else {
    parts.push(`${inputs.rowCount.toLocaleString()} of ${inputs.totalRows.toLocaleString()} rows`);
  }
  if (inputs.range) parts.push(`X ${fmt(inputs.range.lo)}–${fmt(inputs.range.hi)}`);
  return parts.join(" · ");
}

/** What an input-rule sentence states: the row policy, plus "fit" for a tool
 *  that narrows to its own fit range instead of the plot's X range. */
export interface InputRule {
  exclusions: AnalysisRowPolicy["exclusions"];
  selectedRows: AnalysisRowPolicy["selectedRows"];
  range: AnalysisRowPolicy["range"] | "fit";
  offered?: boolean;
}

/** " (1 excluded row, 52 filtered-out rows)": the row state the panels and the reports state in the same words.
 *  `counts` null = not known (empty); nothing dropped = " (none at present)". */
export function rowTally(counts: { excludedCount: number; filteredCount: number } | null): string {
  const rowsOf = (count: number, what: string) => `${count.toLocaleString()} ${what} row${count === 1 ? "" : "s"}`;
  return !counts ? "" : counts.excludedCount + counts.filteredCount === 0 ? " (none at present)"
    : ` (${rowsOf(counts.excludedCount, "excluded")}, ${rowsOf(counts.filteredCount, "filtered-out")})`;
}

/** THE input-rule sentence every analysis tool prints (UX10 P1-12): always the
 *  same three clauses in the same order and grammar, rows, then selected rows,
 *  then the X range, so neighbouring tools that differ say so in the same
 *  place. `counts` null = not known (omitted, never "none"). */
export function inputRuleSentence(
  rule: InputRule,
  facts: { counts: { excludedCount: number; filteredCount: number } | null; rowsNarrowed?: boolean; rangeSet?: boolean; rowRange?: RowRange | null; rowRangeIgnored?: RowRange | null; curveRows?: CurveSpan | null; curveRowsIgnored?: CurveSpan | null },
): string {
  const { counts } = facts;
  const tally = rowTally(counts);
  const rows = `Excluded and filtered-out rows are ${rule.exclusions === "drop" ? "left out" : "included"}${tally}.`;
  const selection = rule.selectedRows === "narrow"
    ? facts.rowsNarrowed ? "Only the selected rows are used." : rule.offered ? "Selected rows are used only when taken in the range section." : "Selected rows narrow the input when present."
    : "Selected rows are not used.";
  const range = rule.range === "narrow"
    ? facts.rangeSet ? "Limited to the X range." : "The graph X range narrows the input when set."
    : rule.range === "fit" ? "The graph X range is not applied; the fit range is." : "The graph X range is not applied.";
  // A fourth clause only when a row range is set: a range exists only when a user sets one.
  // (A tool that does not apply a range set on the worksheet says so, never silently.)
  const limit = facts.rowRange ? ` Limited to ${rowRangeLabel(facts.rowRange)}.`
    : facts.rowRangeIgnored ? ` The row range (${rowRangeLabel(facts.rowRangeIgnored)}) is not applied.` : "";
  const curve = facts.curveRows ? ` Limited to the curve's own rows (${facts.curveRows.label}).` : facts.curveRowsIgnored ? ` The curve's own rows (${facts.curveRowsIgnored.label}) are not applied.` : "";
  return `${rows} ${selection} ${range}${limit}${curve}`;
}

/** The exclusion / filter / selection policy of resolved inputs, stated in full. */
export function analysisRowPolicyNote(inputs: AnalysisInputs): string {
  // A refusal still states the worksheet's row state (except a lazy preview,
  // whose rows are not the real ones).
  const counts = inputs.ok ? (inputs.countsKnown ? inputs : null) : inputs.dataset && inputs.code !== "pending" && inputs.code !== "load-failed" ? rowStateCounts(inputs.dataset) : null;
  return inputRuleSentence(inputs.policy, {
    counts,
    rowsNarrowed: inputs.ok && inputs.rowsNarrowed,
    rangeSet: inputs.ok && inputs.range != null,
    rowRange: inputs.ok ? inputs.rowRange : null,
    rowRangeIgnored: inputs.ok ? inputs.rowRangeIgnored : null,
    curveRows: inputs.ok ? inputs.curveRows : null,
    curveRowsIgnored: inputs.ok ? inputs.curveRowsIgnored : null,
  });
}
