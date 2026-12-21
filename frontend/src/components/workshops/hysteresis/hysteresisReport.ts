// Hysteresis window: the result rows (shared by the panel's table and "Add to report", so the labels cannot
// drift) and what "Add to report" sends (pure): the table as shown, the warnings, the range and the loop figure.

import { withMarkSeries } from "../../../lib/windowReportMarks";
import { defaultPlotView } from "../../../lib/plotview";
import { REPORT_COLOR } from "../../../lib/windowReportColors";
import type { StatisticalResultFigureDraft } from "../../../lib/statisticalResultFigures";
import type { CalcResult } from "../../../lib/types";
import type { WindowReportRow } from "../../../lib/windowReport";
import type { WindowReportSource } from "../../../store/windowReportSend";


const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The panel's rows: name, value (null when not finite: the panel prints a dash) and unit. */
export function hysteresisRows(result: CalcResult, h: string, m: string): WindowReportRow[] {
  const sfd = (result.SFD as Record<string, unknown> | undefined) ?? {};
  const hc = Array.isArray(result.Hc) ? (result.Hc as unknown[]).filter((v): v is number => typeof v === "number" && Number.isFinite(v)) : [];
  const hcFinite = num(result.HcMean) !== null;
  const area = h && m ? `${h}·${m}` : "";
  const row = (name: string, value: unknown, unit: string): WindowReportRow => ({ name, value: num(value), unit });
  return [
    // Hc is half the distance between the two M = 0 crossings; the shift is their midpoint (exchange bias).
    row("Hc", result.HcMean, h),
    ...(typeof result.HcUncertainty === "number" && result.HcUncertainty > 0 ? [row("Hc known to about", result.HcUncertainty, h)] : []),
    // One crossing only: show it, and the notes say Hc cannot be told from a shift.
    ...(!hcFinite && hc.length === 1 ? [row("Only M = 0 crossing", hc[0], h)] : []),
    row("Loop shift", result.HShift, h),
    row("Mr", result.MrMean, m),
    row("Vertical shift", result.MShift, m),
    row("Ms", result.MsMean, m),
    row("Squareness", result.squareness, ""),
    row("Loop area", result.loopArea, area),
    row("SFD peak H", sfd.peakH, h),
    row("SFD FWHM", sfd.fwhm, h),
  ];
}

export interface LoopFigureInput { h: number[]; m: number[]; fieldName: string; momentName: string; hUnit: string; mUnit: string }

const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number" && Number.isFinite(x)) : []);
const fmt = (v: number): string => String(Number(v.toPrecision(4)));
const list = (v: number[], unit: string): string => `${v.map(fmt).join(", ")}${unit ? ` ${unit}` : ""}`;

function loopDraft(name: string, l: LoopFigureInput, result: CalcResult): StatisticalResultFigureDraft {
  const u = (s: string): string => (s ? ` (${s})` : "");
  const reach = Math.max(...l.h.map(Math.abs));
  const hc = nums(result.Hc), mr = nums(result.Mr), ms = nums(result.Ms);
  // The loop's result marks, each with a legend entry: Hc where M = 0, Mr where H = 0, Ms read at the field ends.
  return withMarkSeries(loopCurve(name, l, u), [
    { label: `Hc: ${list(hc, l.hUnit)}`, color: REPORT_COLOR.fit, points: hc.map((x) => ({ x, y: 0 })) },
    { label: `Mr: ${list(mr, l.mUnit)}`, color: REPORT_COLOR.other, points: mr.map((y) => ({ x: 0, y })) },
    { label: `Ms: ${list(ms, l.mUnit)}`, color: REPORT_COLOR.grey, points: ms.map((y) => ({ x: y > 0 ? reach : -reach, y })) },
  ]);
}

function loopCurve(name: string, l: LoopFigureInput, u: (s: string) => string): StatisticalResultFigureDraft {
  return {
    key: "hysteresis-loop", name, description: "The loop analysed: moment against field.", mark: "line",
    data: { time: l.h, values: l.m.map((v) => [v]), labels: [l.momentName], units: [l.mUnit], metadata: { x_column_name: l.fieldName, x_column_unit: l.hUnit, frozenFromAnalysisResult: true } },
    view: { ...defaultPlotView(), plotTitle: name, xAxisLabel: `${l.fieldName}${u(l.hUnit)}`, yAxisLabel: `${l.momentName}${u(l.mUnit)}`, xKey: null, yKeys: [0], showLegend: false, seriesStyles: { 0: { width: 1.5, marker: false, color: REPORT_COLOR.data, explicit: true } } },
  };
}

export interface HysteresisReportInput {
  sourceId: string; sourceName: string; result: CalcResult; loop: LoopFigureInput;
  warnings: readonly string[]; gapWarning: string | null; rangeText: string;
}

export function hysteresisReportSource(i: HysteresisReportInput): WindowReportSource {
  const name = `Hysteresis - ${i.sourceName}`;
  return {
    title: name, window: "hysteresis",
    rows: hysteresisRows(i.result, i.loop.hUnit, i.loop.mUnit),
    settings: [
      "Loop parameters from the two branches of the M-H loop: Hc and the shift from the M = 0 crossings, Mr from the H = 0 crossings, Ms from the high-field plateau.",
      `Field: ${i.loop.fieldName}${i.loop.hUnit ? ` (${i.loop.hUnit})` : ""}. Moment: ${i.loop.momentName}${i.loop.mUnit ? ` (${i.loop.mUnit})` : ""}.`,
      i.rangeText,
    ],
    warnings: [...(i.gapWarning ? [i.gapWarning] : []), ...i.warnings],
    source: { name: i.sourceName, rows: `${i.loop.h.length} points analysed.` },
    draft: loopDraft(name, i.loop, i.result), datasetId: i.sourceId,
    figureCaption: "The loop analysed, moment against field.",
    refs: [{ kind: "dataset", id: i.sourceId, name: i.sourceName }],
  };
}
