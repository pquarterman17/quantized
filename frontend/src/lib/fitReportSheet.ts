// A fit's report as an ordinary worksheet (plan item 61, W42). Pure: the sheet's
// data and the "is it still right?" question; the commit is store/analysisOutputCommit.ts
// (the shared committed-output contract: one undo step, inputs recorded, Out of date when
// the fitted worksheet changes) and the button is components/workshops/curvefit/FitReportSheetAction.tsx.
//
// Layout: one row per fact, three text columns (Section, Item, Text; categorical, so
// copy, CSV, Excel and PDF write the words) and six numeric ones (Value, Error, t-Value,
// Prob>|t|, LCL, UCL). Parameters fill all six; statistics and ANOVA fill Value only.
// The same numbers the Fit report section shows; nothing is computed here.

import type { FitReportResult } from "./api/fitReport";
import type { AnalysisResult, AnalysisResultProducer } from "./analysisResult";
import type { ColumnProps } from "./columnProps";
import { COMMIT_KEY_PARAM } from "./committedOutputGraph";
import { REPORT_SHEET_KIND } from "./reportSheetKind";
import { CELL_LOOKS_KEY } from "./rowSidecars";
import { autofitColWidth } from "./gridwindow";
import type { DataStruct, Dataset } from "./types";

/** The calendar date on the user's clock (not UTC: a report written at 23:30 is that day's), YYYY-MM-DD. */
export function localDate(d: Date = new Date()): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export const FIT_REPORT_PRODUCER: AnalysisResultProducer = { id: "curvefit-report", label: "Fit report sheet", version: 1 };

const NUM = Number.NaN;
const num = (v: number | null | undefined): number => (v == null || !Number.isFinite(v) ? NUM : v);

export interface ReportSheetInput {
  sourceName: string;
  /** The sheet tab: "Linear fit report". */
  sheetName: string;
  model: string;
  /** "y = A·exp(−x/τ) + C" or "y = Model(x)". */
  equation: string;
  xName: string;
  yName: string;
  paramNames: readonly string[];
  weighted: boolean;
  rep: FitReportResult;
  /** What a small-angle fit was smeared by (or that it was not): one sentence, absent for other models. */
  resolution?: string;
  /** Calendar date of the report, YYYY-MM-DD. */
  date: string;
}

interface Row { section: string; item: string; text?: string; nums: number[] }

const pct = (level: number): string => `${+(level * 100).toFixed(2)}%`;

function rowsOf(i: ReportSheetInput): Row[] {
  const { rep } = i;
  const rows: Row[] = [
    { section: "Notes", item: "Model", text: i.model, nums: [] },
    { section: "Notes", item: "Equation", text: i.equation, nums: [] },
    { section: "Notes", item: "Data", text: `${i.sourceName} (x: ${i.xName}, y: ${i.yName})`, nums: [] },
    { section: "Notes", item: "Weighting", text: i.weighted ? "weighted" : "unweighted", nums: [] },
    ...(i.resolution ? [{ section: "Notes", item: "Resolution", text: i.resolution, nums: [] as number[] }] : []),
    { section: "Notes", item: "Date", text: i.date, nums: [] },
  ];
  rep.parameters.forEach((p, k) => rows.push({
    section: "Parameters", item: i.paramNames[k] ?? `p${k}`, nums: [num(p.value), num(p.error), num(p.t), num(p.prob), num(p.lcl), num(p.ucl)],
  }));
  const s = rep.stats;
  for (const [item, v] of [
    ["Number of points", s.n], ["Degrees of freedom", s.dof], ["Residual sum of squares", s.rss], ["Reduced χ²", s.reducedChiSq],
    ["R² (COD)", s.R2], ["Adj. R²", s.adjR2], ["Root-MSE (divided by degrees of freedom)", s.rootMSE],
  ] as const) rows.push({ section: i.weighted ? "Statistics (weighted)" : "Statistics", item, nums: [num(v)] });
  for (const a of rep.anova) {
    for (const [what, v] of [["DF", a.df], ["Sum of Squares", a.ss], ["Mean Square", a.ms], ["F Value", a.f], ["Prob>F", a.prob]] as const) {
      if (v != null) rows.push({ section: "ANOVA", item: `${a.source}: ${what}`, nums: [num(v)] });
    }
  }
  return rows;
}

/** The report worksheet: text columns as categorical channels (levels in first-seen order). */
export function reportSheetData(i: ReportSheetInput): DataStruct {
  const rows = rowsOf(i);
  const lv = pct(i.rep.level);
  const levels: string[][] = [[], [], []];
  const code = (c: number, text: string | undefined): number => {
    if (text === undefined) return NUM;
    let k = levels[c]!.indexOf(text);
    if (k < 0) k = levels[c]!.push(text) - 1;
    return k;
  };
  const values = rows.map((r) => [code(0, r.section), code(1, r.item), code(2, r.text), ...Array.from({ length: 6 }, (_, k) => r.nums[k] ?? NUM)]);
  const labels = ["Section", "Item", "Text", "Value", "Error", "t-Value", "Prob>|t|", `LCL (${lv})`, `UCL (${lv})`];
  return {
    time: rows.map((_, r) => r + 1),
    values,
    labels,
    units: Array.from({ length: 9 }, () => ""),
    cat_levels: { 0: levels[0]!, 1: levels[1]!, 2: levels[2]! },
    metadata: {
      x_column_name: "Row", x_column_unit: "",
      // The tab reads "Linear fit report", not the first word of the worksheet's name.
      sheet_name: i.sheetName,
      sheet_kind: REPORT_SHEET_KIND, // opens as a worksheet from the Library, never as a plot
      // A plot of this sheet made on purpose offers its number columns (Value to UCL), never the text codes.
      default_value_channels: [3, 4, 5, 6, 7, 8],
      // Words read left aligned (a cell look on the whole column); numbers keep the grid's right alignment.
      [CELL_LOOKS_KEY]: { 0: { "*": { align: "left" } }, 1: { "*": { align: "left" } }, 2: { "*": { align: "left" } } },
    },
  };
}

/** Column widths that fit the report's words, and the row number shown whole. Written once, with the sheet, and
 *  NOT part of "edited since it was added" for this producer (lib/committedOutputReopen.ts), so a user's own
 *  resize never blocks Update. Keyed by channel (-1 = X). */
export function reportColumnProps(data: DataStruct): Record<number, ColumnProps> {
  const out: Record<number, ColumnProps> = { [-1]: { width: 56, format: { kind: "decimal", digits: 0 } } };
  data.labels.forEach((label, c) => {
    const levels = data.cat_levels?.[c];
    // The number columns read like the fit panel's table: 6 significant digits, plain in the usual range (the stored
    // values keep full precision). An older release does not know the kind and draws the default.
    out[c] = { width: autofitColWidth(levels ? [label, ...levels] : [label, "-4.06456e-20"]), ...(levels ? {} : { format: { kind: "general", digits: 6 } as const }) };
  });
  return out;
}

/** What the report was computed from, recorded with the commit and compared later. */
export interface ReportFitStamp { model: string; yKey: number; params: number[] }

/** The report result of `source`'s fit of channel `yKey`, if one exists. */
export function findReportResult(results: readonly AnalysisResult[], sourceId: string, yKey: number): AnalysisResult | null {
  // The newest one: an edited sheet that Update left alone is followed by the new sheet it added.
  for (const r of [...results].reverse()) {
    if (r.producer.id !== FIT_REPORT_PRODUCER.id || r.sources[0]?.datasetId !== sourceId || typeof r.parameters?.[COMMIT_KEY_PARAM] !== "string") continue;
    const stamp = stampOf(r);
    if (stamp && stamp.yKey === yKey) return r;
  }
  return null;
}

function stampOf(r: AnalysisResult): ReportFitStamp | null {
  const settings = r.parameters?.["settings"];
  const s = settings && typeof settings === "object" && !Array.isArray(settings) ? (settings as Record<string, unknown>) : null;
  if (!s || typeof s["model"] !== "string" || typeof s["yKey"] !== "number" || !Array.isArray(s["params"])) return null;
  return { model: s["model"], yKey: s["yKey"], params: s["params"].map((p) => (typeof p === "number" ? p : NUM)) };
}

const sameParams = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, k) => Object.is(v, b[k]) || Math.abs(v - b[k]!) <= 1e-9 * Math.max(1, Math.abs(v)));

export type ReportSheetStatus =
  | { kind: "current" }
  | { kind: "stale"; reason: string };

/** The report sheet `ds` is, with whether its numbers still match the fit and its data; null for any other worksheet. */
export function reportSheetStatus(
  ds: Pick<Dataset, "id">,
  results: readonly AnalysisResult[],
  datasets: readonly Pick<Dataset, "id" | "fitSpec">[],
  staleDatasets: readonly string[],
): ReportSheetStatus | null {
  const result = results.find((r) => r.producer.id === FIT_REPORT_PRODUCER.id && r.outputs.some((o) => o.datasetId === ds.id));
  if (!result) return null;
  const source = datasets.find((d) => d.id === result.sources[0]?.datasetId);
  if (!source) return { kind: "stale", reason: "the worksheet this fit was made on is gone" };
  if (result.stale || staleDatasets.includes(ds.id)) return { kind: "stale", reason: "the data changed since this fit" };
  const stamp = stampOf(result);
  const spec = source.fitSpec;
  if (stamp && spec && spec.yKey === stamp.yKey && (spec.model !== stamp.model || (spec.params && !sameParams(spec.params, stamp.params)))) {
    return { kind: "stale", reason: "the fit was recalculated since this report" };
  }
  return { kind: "current" };
}
