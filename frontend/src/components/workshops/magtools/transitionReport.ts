// Transition pane: what "Add to report" sends (pure). Per temperature sweep, each method's value with its
// error (or why it gave none), as TransitionResult prints it; the figure is the curve with each headline
// temperature marked as a point with its error bar.

import { REPORT_COLOR } from "../../../lib/windowReportColors";
import type { TransitionResponse } from "../../../lib/api/magneticTransition";
import { defaultPlotView } from "../../../lib/plotview";
import type { StatisticalResultFigureDraft } from "../../../lib/statisticalResultFigures";
import type { WindowReportRow } from "../../../lib/windowReport";
import type { WindowReportSource } from "../../../store/windowReportSend";
import { withMarkSeries } from "../../../lib/windowReportMarks";
import { endText, markLabel, rowSentence, SYMBOL, sig2, tcText } from "./transitionData";

export interface TransitionReportInput {
  sourceId: string; sourceName: string; response: string; unit: string;
  series: { t: number[]; v: number[] };
  res: TransitionResponse; methodText: string; windowText: string;
}

const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

export function transitionRows(res: TransitionResponse): WindowReportRow[] {
  return res.branches.flatMap((b) => b.results.flatMap((r): WindowReportRow[] => {
    const tag = `${cap(b.label)}: ${SYMBOL[r.method] ?? "T"} (${r.label})`;
    if (!r.ok || r.t == null) return [{ name: tag, value: rowSentence(r) }];
    return [
      { name: tag, value: r.t, error: r.err, unit: "K" },
      ...(r.width != null ? [
        { name: `${cap(b.label)}: onset`, value: r.onset ?? null, error: r.onset_err, unit: "K" },
        { name: `${cap(b.label)}: 10–90 % width`, value: r.width, error: r.width_err, unit: "K" },
      ] : []),
    ];
  }));
}

function transitionDraft(name: string, i: TransitionReportInput): StatisticalResultFigureDraft {
  const found = i.res.branches.flatMap((b, k) => {
    const r = b.results.find((x) => x.ok && x.t != null);
    return r && r.t != null ? [{ t: r.t, err: r.err, row: r, branch: b.label, k }] : [];
  });
  const at = (t: number): number => { // the curve's value at the temperature, from its nearest point
    let best = 0;
    i.series.t.forEach((x, k) => { if (Math.abs(x - t) < Math.abs(i.series.t[best]! - t)) best = k; });
    return i.series.v[best] ?? Number.NaN;
  };
  const curve: StatisticalResultFigureDraft = {
    key: "transition", name, description: "The curve with the transition temperatures marked.", mark: "line",
    data: { time: [...i.series.t], values: i.series.v.map((v) => [v]), labels: [i.response], units: [i.unit], metadata: { x_column_name: "Temperature", x_column_unit: "K", frozenFromAnalysisResult: true } },
    view: {
      ...defaultPlotView(), plotTitle: name, xAxisLabel: "Temperature (K)", yAxisLabel: `${i.response}${i.unit ? ` (${i.unit})` : ""}`,
      xKey: null, yKeys: [0], showLegend: false,
      seriesStyles: { 0: { width: 1.5, marker: false, color: REPORT_COLOR.data, explicit: true } },
    },
  };
  // One mark per sweep, labelled as the window labels it (symbol = value ± error), the ± drawn as a bar.
  const colours = [REPORT_COLOR.fit, REPORT_COLOR.other, REPORT_COLOR.grey, REPORT_COLOR.data];
  return withMarkSeries(curve, found.map((f) => ({
    label: markLabel(f.row, f.branch, found.length > 1), color: colours[f.k % colours.length]!,
    points: [{ x: f.t, y: at(f.t), xErr: f.err }],
  })));
}

export function transitionReportSource(i: TransitionReportInput): WindowReportSource {
  const name = `Transition temperature - ${i.sourceName}`;
  const branchLines = i.res.branches.map((b) =>
    `${cap(b.label)}: ${endText(b.t_min, b.spacing_k)} to ${endText(b.t_max, b.spacing_k)} K, ${b.n_points} distinct temperatures (${b.n_rows} rows).`
    + (b.window_k > 0 ? ` Smoothing window ± ${sig2(b.window_k)} K${b.window_auto ? " (chosen from the noise)" : ""}, point spacing ${sig2(b.spacing_k)} K, noise ${sig2(100 * b.noise_relative)} % of the curve's range.` : ""));
  const warnings = [
    ...(i.res.branches.length === 0 ? ["No temperature sweep could be analysed."] : []),
    ...i.res.branches.flatMap((b) => b.results.flatMap((r) => (r.ok ? (r.notes ?? []) : []))),
    ...i.res.notes,
  ];
  const chosen = i.res.branches.flatMap((b) => b.results.filter((r) => r.chosen_automatically).map(() => `Method chosen for this curve: ${b.suggestion_reason}`));
  return {
    title: name, window: "transition", rows: transitionRows(i.res),
    settings: [i.methodText, i.windowText, ...branchLines, ...chosen],
    warnings,
    notes: i.res.hysteresis.map((h) => `Hysteresis, ${h.label.toLowerCase()}: ${h.branches[0]} minus ${h.branches[1]} = ${tcText(h.delta, h.err)}${h.significant ? ": the two sweeps differ by more than twice the error." : ": the two sweeps agree within twice the error."}`),
    source: { name: i.sourceName }, draft: transitionDraft(name, i), datasetId: i.sourceId,
    figureCaption: "The curve with each headline transition temperature marked, with its error bar.",
    refs: [{ kind: "dataset", id: i.sourceId, name: i.sourceName }],
  };
}
