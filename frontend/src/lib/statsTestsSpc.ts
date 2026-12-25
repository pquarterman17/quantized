// Statistical-tests workshop — SPC control charts and process capability
// (GAP_AUDIT_9 J14): catalog entries, settings and the pure request builder.
// Delegated to by statsTests.ts so that file stays small.
//
// Rows keep their worksheet ORDER (a control chart is a time series) and drop
// any row where a needed column is not finite, so each surviving row is still
// one observation. Subgroups come from a subgroup column (rows sharing a value,
// in order of first appearance) or from a fixed size counted along the WORKSHEET
// rows, where a dropped row thins its subgroup and moves nothing (spcSubgroups.ts).
//
// Provisional, owner to confirm: there is NO default specification limit (the
// capability test refuses without one); Western Electric rules are all off by
// default and each is an option; rule 4 defaults to a run of 8; charts use the
// published constants for subgroup sizes 2..25 only.

import type { StatsTestRequest } from "./api/statsTests";
import { baselineRequest, baselineSettings, DEFAULT_SPC_BASELINE, restoreSpcBaseline, type SpcBaseline } from "./statsTestsSpcBaseline";
import type { SpcChartKind } from "./api/statsTestsSpc";
import { capabilityRefusal, emptyNamedTrace, fixedSubgroups, gapsMoveSubgroups, pointRowTrace, type SubgroupRows, type SubgroupTrace, type TestRows } from "./spcSubgroups";
import { measurementOf } from "./spcFrozenMatch";
import { columnDisplayName } from "./statschooser";
import { groupLevelName, groupNaming, orderedSubgroups, subgroupNames } from "./textGroupNames";
import type { DataStruct } from "./types";
import type { BuildOutcome, TestDef, TestParams, TestSelection } from "./statsTests";

export type SpcRuleId = "we1" | "we2" | "we3" | "we4" | "nel5" | "nel6" | "nel7" | "nel8";

export type SpcParams = {
  chart: SpcChartKind;
  /** X-bar charts / capability with subgroups: a subgroup column, or a fixed size. */
  subgroupMode: "column" | "size";
  subgroupSize: number;
  /** Fixed size: which rows it counts. ABSENT = settings saved before the choice existed, when the gaps were closed
   *  up: they run by worksheet rows now, and the result says so where that changes the subgroups (owner decision). */
  subgroupRows?: SubgroupRows;
  /** Capability only: estimate within sigma from subgroups (else moving range). */
  useSubgroups: boolean;
  sigmaMethod: "range" | "sd";
  /** P / NP / U: sample sizes from a column, or one constant. */
  sizeMode: "column" | "constant";
  sampleSize: number;
  rules: Record<SpcRuleId, boolean>;
  runLength: number;
  /** EWMA / CUSUM (provisional defaults, owner to confirm): weight lambda, limit width L,
   *  reference value k and decision interval h (the last two in sigma units). */
  ewmaLambda: number;
  ewmaWidth: number;
  cusumK: number;
  cusumH: number;
  /** EWMA / CUSUM in-control target and sigma; `null` = estimate from the data. */
  chartTarget: number | null;
  chartSigma: number | null;
  /** Specification limits: `null` = not set (no default). */
  lsl: number | null;
  usl: number | null;
  target: number | null;
  /** X-bar Phase I / II: baseline subgroups whose limits are computed and frozen, or a frozen set applied. */
  baseline: SpcBaseline;
};

export const DEFAULT_SPC: SpcParams = {
  chart: "imr", subgroupMode: "size", subgroupSize: 5, subgroupRows: "worksheet", useSubgroups: false, sigmaMethod: "range",
  sizeMode: "column", sampleSize: 100,
  rules: { we1: false, we2: false, we3: false, we4: false, nel5: false, nel6: false, nel7: false, nel8: false },
  runLength: 8, ewmaLambda: 0.2, ewmaWidth: 3, cusumK: 0.5, cusumH: 5, chartTarget: null, chartSigma: null,
  lsl: null, usl: null, target: null, baseline: DEFAULT_SPC_BASELINE,
};

export const SPC_CHARTS: readonly { id: SpcChartKind; label: string }[] = [
  { id: "imr", label: "Individuals and moving range (I-MR)" },
  { id: "xbar-r", label: "X-bar and R (subgroups)" },
  { id: "xbar-s", label: "X-bar and S (subgroups)" },
  { id: "p", label: "P chart (proportion defective)" },
  { id: "np", label: "NP chart (number defective, constant n)" },
  { id: "c", label: "C chart (defects per unit)" },
  { id: "u", label: "U chart (defects per varying unit)" },
  { id: "ewma", label: "EWMA (small sustained shifts)" },
  { id: "cusum", label: "CUSUM, tabular (small sustained shifts)" },
];

/** Charts that read one column of individual values and take a target and sigma. */
export const SPC_MEMORY_CHARTS: ReadonlySet<SpcChartKind> = new Set<SpcChartKind>(["ewma", "cusum"]);

export const SPC_RULES: readonly { id: SpcRuleId; label: string }[] = [
  { id: "we1", label: "1 point beyond 3σ" },
  { id: "we2", label: "2 of 3 beyond 2σ (same side)" },
  { id: "we3", label: "4 of 5 beyond 1σ (same side)" },
  { id: "we4", label: "run on one side of the center" },
];

/** Rules 5-8 (Nelson-style; their numbers here are the position after we1-we4). */
export const SPC_NELSON_RULES: readonly { id: SpcRuleId; label: string }[] = [
  { id: "nel5", label: "6 in a row steadily rising or falling" },
  { id: "nel6", label: "14 in a row alternating up and down" },
  { id: "nel7", label: "15 in a row within 1σ of the center" },
  { id: "nel8", label: "8 in a row beyond 1σ (either side)" },
];

export const SPC_TESTS: readonly TestDef[] = [
  { id: "control-chart", family: "Quality (SPC)", label: "Control chart", input: "spc", blurb: "Is the process stable? X-bar/R, X-bar/S, I-MR, P, NP, C or U chart with ±3σ limits and run rules, or an EWMA / CUSUM chart for small sustained shifts." },
  { id: "capability", family: "Quality (SPC)", label: "Process capability (Cp, Cpk, Pp, Ppk)", input: "spc", blurb: "How well does the process fit between your specification limits? Enter LSL and/or USL." },
];

export const SPC_IDS: ReadonlySet<string> = new Set(SPC_TESTS.map((t) => t.id));

const SUBGROUP_CHARTS: ReadonlySet<SpcChartKind> = new Set(["xbar-r", "xbar-s"]);
const col = (data: DataStruct, i: number): number[] => (i < 0 ? data.time : data.values.map((r) => r[i]));
const fail = (error: string): BuildOutcome => ({ ok: false, error });

/** Whether the chart / test reads a subgroup structure. */
export function spcUsesSubgroups(id: string, p: SpcParams): boolean {
  return id === "capability" ? p.useSubgroups : SUBGROUP_CHARTS.has(p.chart);
}

/** Whether the chart reads a count + (column) size pair. */
export function spcUsesSizeColumn(id: string, p: SpcParams): boolean {
  return id === "control-chart" && (p.chart === "p" || p.chart === "np" || p.chart === "u") && p.sizeMode === "column";
}

/** Worksheet columns the SPC tests read, in builder order. */
export function spcColumns(id: string, sel: TestSelection, p: SpcParams): number[] {
  const out = [sel.x];
  if (spcUsesSubgroups(id, p) && p.subgroupMode === "column") out.push(sel.byCol);
  if (spcUsesSizeColumn(id, p)) out.push(sel.y);
  return out;
}

function distinct(cols: number[]): boolean {
  return new Set(cols).size === cols.length;
}

/** Rows (in order) where every column is finite; column-major. */
function rowsOf(data: DataStruct, cols: number[]): number[][] {
  const src = cols.map((c) => col(data, c));
  const n = Math.min(...src.map((s) => s.length));
  const out: number[][] = cols.map(() => []);
  for (let i = 0; i < n; i++) {
    if (!src.every((s) => Number.isFinite(s[i]))) continue;
    src.forEach((s, k) => out[k].push(s[i]));
  }
  return out;
}

/** Data rows with no worksheet position given are the whole sheet, row for row. */
const wholeSheet = (n: number): TestRows => ({ ids: Array.from({ length: n }, (_, i) => i), from: 0, to: n - 1 });

/** The subgroups a chart or capability run would use, or why there are none: what Run sends and what the panel previews. */
export function spcSubgroups(
  id: string, data: DataStruct, sel: TestSelection, p: SpcParams, rows?: TestRows,
): { groups: (number | null)[][]; trace?: SubgroupTrace; order?: number[] } | string | null {
  if (!spcUsesSubgroups(id, p)) return null;
  if (p.subgroupMode === "column") {
    const [x, codes] = rowsOf(data, [sel.x, sel.byCol]);
    const cut = orderedSubgroups(x, codes);
    const known = new Set(cut.order);
    const blank = [...new Set(col(data, sel.byCol).filter((c) => Number.isFinite(c) && !known.has(c)))];
    if (blank.length === 0) return cut;
    const naming = groupNaming(data, sel.byCol);
    return { ...cut, trace: emptyNamedTrace(blank.map((c) => String(groupLevelName(naming, c)))) };
  }
  const cut = fixedSubgroups(col(data, sel.x), rows ?? wholeSheet(data.time.length), p.subgroupSize, p.subgroupRows ?? "worksheet");
  if (typeof cut === "string") return p.subgroupRows === undefined ? `${cut} The grouping changed since this setup was saved: it used to close the gaps up.` : cut;
  if (!cut.trace || p.subgroupRows !== undefined || !gapsMoveSubgroups(cut.trace)) return cut;
  return { groups: cut.groups, trace: { ...cut.trace, regrouped: true } };
}

/** The settings a finished run is remembered with: the grouping it used, stated. A run that cut no fixed-size
 *  subgroups leaves old settings as they are, so the first one that does can still say the grouping changed. */
export const settledSpc = (id: string, p: SpcParams): SpcParams =>
  p.subgroupRows || p.subgroupMode !== "size" || !spcUsesSubgroups(id, p) ? p : { ...p, subgroupRows: "worksheet" };

/** Saved form of a run whose gaps thinned its worksheet-row subgroups. Every release before the rule existed checks
 *  `subgroupMode` against "column" / "size", so it shows such a result but does not offer to rerun it: a rerun there
 *  would close the gaps up and give another answer without a word. Without short subgroups both rules agree and the
 *  plain "size" stays. `restoreSpc` reads it back. */
export const SAVED_BY_ROW = "size-by-row";
export function spcForSave(id: string, p: SpcParams, trace?: SubgroupTrace): SpcParams {
  const s = settledSpc(id, p);
  return gapsMoveSubgroups(trace) ? { ...s, subgroupMode: SAVED_BY_ROW as SpcParams["subgroupMode"] } : s;
}

function memoryProblem(p: SpcParams): string | null {
  if (p.chart === "ewma") {
    if (!(p.ewmaLambda > 0 && p.ewmaLambda <= 1)) return "λ must be greater than 0 and at most 1.";
    if (!(p.ewmaWidth > 0)) return "L (limit width in σ) must be greater than 0.";
  } else {
    if (!(p.cusumK >= 0)) return "k (reference value, in σ) must be 0 or more.";
    if (!(p.cusumH > 0)) return "h (decision interval, in σ) must be greater than 0.";
  }
  if (p.chartSigma != null && !(p.chartSigma > 0)) return "σ must be greater than 0 (leave it blank to estimate it from the data).";
  return null;
}

/** Build the request for an SPC test, or say plainly what is missing. */
export function buildSpcRequest(id: string, data: DataStruct | null, sel: TestSelection, tp: TestParams, source?: TestRows): BuildOutcome {
  if (!data) return fail("Select a dataset to analyze.");
  const p = tp.spc;
  const name = (c: number) => columnDisplayName(data, c);
  const cols = spcColumns(id, sel, p);
  if (!distinct(cols)) return fail("Pick different columns for the data, the subgroup and the sample size.");
  const labels = cols.map(name);
  const rows = rowsOf(data, cols);
  const x = rows[0];
  if (x.length === 0) return fail(`${name(sel.x)} has no finite values.`);
  const grouped = spcSubgroups(id, data, sel, p, source);
  if (typeof grouped === "string") return fail(grouped);
  const subgroups = grouped?.groups ?? null;
  // A named (text / categorical) subgroup column: the chart's points carry its level names (lib/textGroupNames).
  const naming = p.subgroupMode === "column" && grouped?.order ? groupNaming(data, sel.byCol, grouped.order) : undefined;
  const groups = { ...(naming ? { groups: naming } : {}), ...(grouped?.trace ? { trace: grouped.trace } : {}) };

  if (id === "capability") {
    if (p.lsl == null && p.usl == null) return fail("Enter at least one specification limit (LSL and/or USL); there is no default.");
    if (subgroups) {
      const sizes = subgroups.map((g) => g.filter((v) => v !== null).length);
      const names = p.subgroupMode === "column" ? naming ? subgroupNames(naming) : grouped?.order?.map(String) : undefined;
      const why = capabilityRefusal(sizes, p.subgroupMode === "size" ? p.subgroupSize : null, names);
      if (why) return fail(why);
    }
    const full = subgroups?.filter((g) => g.some((v) => v !== null)); // an empty subgroup has nothing to estimate from
    const body = {
      values: x, lsl: p.lsl, usl: p.usl, target: p.target, alpha: tp.alpha, sigma_method: p.sigmaMethod,
      ...(full ? { subgroups: full } : {}),
    };
    return { ok: true, request: { id: "capability", body } as StatsTestRequest, labels, ...groups };
  }
  const rules = (Object.keys(p.rules) as SpcRuleId[]).filter((r) => p.rules[r]);
  const common = { chart: p.chart, rules, run_length: p.runLength };
  // Charts with one point per row say which row each point is (X-bar traces its subgroups instead).
  const pointTrace = p.chart === "xbar-r" || p.chart === "xbar-s" ? undefined : pointRowTrace(cols.map((c) => col(data, c)), source ?? wholeSheet(data.time.length));
  const at = pointTrace ? { trace: pointTrace } : {};
  if (SPC_MEMORY_CHARTS.has(p.chart)) {
    const bad = memoryProblem(p);
    if (bad) return fail(bad);
    const body = {
      chart: p.chart, values: x, ewma_lambda: p.ewmaLambda, ewma_width: p.ewmaWidth, cusum_k: p.cusumK, cusum_h: p.cusumH,
      ...(p.chartTarget != null ? { target: p.chartTarget } : {}), ...(p.chartSigma != null ? { sigma: p.chartSigma } : {}),
    };
    return { ok: true, request: { id: "control-chart", body } as StatsTestRequest, labels, ...at };
  }
  if (p.chart === "xbar-r" || p.chart === "xbar-s") {
    const phase = baselineRequest(p.baseline, p.chart, measurementOf(data, sel.x, source?.sheet));
    if ("error" in phase) return fail(phase.error);
    return { ok: true, request: { id: "control-chart", body: { ...common, subgroups, ...phase.fields } } as StatsTestRequest, labels, ...groups };
  }
  if (p.chart === "imr") return { ok: true, request: { id: "control-chart", body: { ...common, values: x } } as StatsTestRequest, labels, ...at };
  if (p.chart === "c") return { ok: true, request: { id: "control-chart", body: { ...common, counts: x } } as StatsTestRequest, labels, ...at };
  const sizes = p.sizeMode === "column" ? rows[1] : x.map(() => p.sampleSize);
  return { ok: true, request: { id: "control-chart", body: { ...common, counts: x, sizes } } as StatsTestRequest, labels, ...at };
}

const fmt = (v: number | null): string => (v == null ? "not set" : String(v));

const fixedSizeText = (p: SpcParams): string =>
  `fixed size ${p.subgroupSize}${p.subgroupRows === "worksheet" ? ", by worksheet rows" : p.subgroupRows === "usable" ? ", consecutive usable rows" : ""}`;

/** The subgroup definition in words, naming the column: what a frozen limit set records. */
export const spcGrouping = (nameOf: (column: number) => string, sel: TestSelection, p: SpcParams): string =>
  p.subgroupMode === "column" ? `by column ${nameOf(sel.byCol)}` : fixedSizeText(p);

/** The SPC settings a result / input review shows (label, value). */
export function spcSettings(id: string, tp: TestParams): [string, string][] {
  const p = tp.spc;
  const out: [string, string][] = [];
  if (id === "control-chart") {
    out.push(["Chart", SPC_CHARTS.find((c) => c.id === p.chart)?.label ?? p.chart]);
    const on = SPC_RULES.filter((r) => p.rules[r.id]).map((r) => (r.id === "we4" ? `${p.runLength} in a row on one side` : r.label));
    if (SPC_MEMORY_CHARTS.has(p.chart)) {
      out.push(p.chart === "ewma" ? ["λ / L", `${p.ewmaLambda} / ${p.ewmaWidth}`] : ["k / h (σ units)", `${p.cusumK} / ${p.cusumH}`]);
      out.push(["Target", p.chartTarget == null ? "estimated from the data" : String(p.chartTarget)]);
      out.push(["σ", p.chartSigma == null ? "estimated from MR-bar / d2" : String(p.chartSigma)]);
    } else {
      out.push(["Run rules", on.length ? on.join("; ") : "none"]);
    }
  } else {
    out.push(["LSL", fmt(p.lsl)], ["USL", fmt(p.usl)], ["Target", fmt(p.target)]);
    out.push(["Within sigma", p.useSubgroups ? (p.sigmaMethod === "sd" ? "S-bar / c4 (subgroups)" : "R-bar / d2 (subgroups)") : "MR-bar / d2 (moving range)"]);
  }
  if (id === "control-chart" && (p.chart === "xbar-r" || p.chart === "xbar-s")) out.push(...baselineSettings(p.baseline));
  if (spcUsesSubgroups(id, p)) out.push(["Subgroups", p.subgroupMode === "column" ? "by subgroup column" : fixedSizeText(p)]);
  if (id === "control-chart" && (p.chart === "p" || p.chart === "np" || p.chart === "u")) {
    out.push(["Sample size", p.sizeMode === "column" ? "from a column" : String(p.sampleSize)]);
  }
  return out;
}

const RULE_KEYS: SpcRuleId[] = ["we1", "we2", "we3", "we4", "nel5", "nel6", "nel7", "nel8"];
const CHART_IDS = SPC_CHARTS.map((c) => c.id as string);
const nullNum = (v: unknown): boolean => v === null || (typeof v === "number" && Number.isFinite(v));

/** Restore `spc` from a saved record: absent -> defaults; present but invalid -> null. */
export function restoreSpc(raw: unknown): SpcParams | null {
  if (raw === undefined) return DEFAULT_SPC;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  // Fields added after J14 (EWMA / CUSUM, rules 5-8) default when a result predates them.
  const { ewmaLambda, ewmaWidth, cusumK, cusumH, chartTarget, chartSigma } = DEFAULT_SPC;
  const r = { ewmaLambda, ewmaWidth, cusumK, cusumH, chartTarget, chartSigma, baseline: DEFAULT_SPC_BASELINE, ...(raw as Record<string, unknown>) } as Record<string, unknown>;
  const rules = typeof r.rules === "object" && r.rules !== null ? { ...DEFAULT_SPC.rules, ...(r.rules as Record<string, unknown>) } : null;
  r.rules = rules;
  if (r.subgroupMode === SAVED_BY_ROW) r.subgroupMode = "size"; // see spcForSave
  const ok =
    [r.ewmaLambda, r.ewmaWidth, r.cusumK, r.cusumH].every((v) => typeof v === "number" && Number.isFinite(v)) &&
    [r.chartTarget, r.chartSigma].every(nullNum) &&
    CHART_IDS.includes(String(r.chart)) && ["column", "size"].includes(String(r.subgroupMode)) &&
    [undefined, "worksheet", "usable"].includes(r.subgroupRows as undefined) &&
    ["column", "constant"].includes(String(r.sizeMode)) && ["range", "sd"].includes(String(r.sigmaMethod)) &&
    typeof r.useSubgroups === "boolean" &&
    [r.subgroupSize, r.sampleSize, r.runLength].every((v) => typeof v === "number" && Number.isFinite(v)) &&
    [r.lsl, r.usl, r.target].every(nullNum) && restoreSpcBaseline(r.baseline) !== null &&
    typeof rules === "object" && rules !== null && RULE_KEYS.every((k) => typeof rules[k] === "boolean");
  return ok ? (r as unknown as SpcParams) : null;
}
