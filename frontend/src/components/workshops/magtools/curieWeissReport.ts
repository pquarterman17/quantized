// Curie-Weiss pane: what "Add to report" sends (pure). The numbers, errors, units, warnings and notes are the
// ones the pane prints under the fit; the figure is the 1/χ worksheet the fit created (data, fit line, error bars).

import { defaultPlotView } from "../../../lib/plotview";
import { REPORT_COLOR } from "../../../lib/windowReportColors";
import type { StatisticalResultFigureDraft } from "../../../lib/statisticalResultFigures";
import type { Dataset } from "../../../lib/types";
import type { WindowReportRow } from "../../../lib/windowReport";
import type { WindowReportSource } from "../../../store/windowReportSend";

/** The inputs of the run, frozen when the fit returned. */
export interface CurieWeissRun {
  sourceId: string;
  sourceName: string;
  response: string;
  responseUnit: string;
  basis: string;
  fieldColumn: string | null;
  sampleMassG: number | null;
  molarMass: number | null;
  fitRange: readonly [number, number];
  includeChi0: boolean;
  outputId: string;
}

export interface CurieWeissNumbers {
  theta: number | null; thetaErr: number | null; curie: number | null; curieErr: number | null; chi0: number | null;
  moment: number | null; r2: number | null; nFit: number;
}

/** The rows the pane's line prints, in its order. */
export function curieWeissRows(n: CurieWeissNumbers): WindowReportRow[] {
  return [
    { name: "θCW", value: n.theta, error: n.thetaErr, unit: "K" },
    { name: "C", value: n.curie, error: n.curieErr, unit: "cm³·K/mol" },
    ...(n.chi0 != null ? [{ name: "χ₀", value: n.chi0, unit: "cm³/mol" }] : []),
    { name: "μeff", value: n.moment, unit: "μB" },
    { name: "R²", value: n.r2 },
    { name: "n", value: n.nFit },
  ];
}

export function curieWeissFigure(output: Dataset | undefined, name: string): StatisticalResultFigureDraft | null {
  if (!output || output.data.labels.length < 2) return null;
  return {
    key: "curie-weiss", name, description: "Inverse susceptibility against temperature, with the Curie-Weiss fit.", mark: "line",
    data: structuredClone(output.data), errors: (output.errorRoles ?? []).filter((r) => r.axis === "y" && r.target === 0),
    view: {
      ...defaultPlotView(), plotTitle: name, xAxisLabel: "Temperature (K)", yAxisLabel: `${output.data.labels[0]} (${output.data.units[0]})`,
      xKey: null, yKeys: [0, 1], showLegend: true,
      seriesStyles: { 0: { width: 0, marker: true, markerSize: 3, color: REPORT_COLOR.data, explicit: true }, 1: { width: 2, marker: false, color: REPORT_COLOR.fit, explicit: true } },
    },
  };
}

export function curieWeissReportSource(
  run: CurieWeissRun, n: CurieWeissNumbers, warning: string | null, notes: string | null, output: Dataset | undefined,
): WindowReportSource {
  const name = `Curie-Weiss - ${run.sourceName}`;
  return {
    title: name, window: "curie-weiss", rows: curieWeissRows(n),
    settings: [
      "Fits 1/χ against temperature: 1/χ = (T - θ) / C" + (run.includeChi0 ? ", with a temperature-independent term χ₀." : "."),
      `Response: ${run.response}${run.responseUnit ? ` (${run.responseUnit})` : ""}; basis: ${run.basis}.`,
      `Fit T range (K): ${run.fitRange[0]} to ${run.fitRange[1]}.`,
      ...(run.fieldColumn ? [`Applied field column: ${run.fieldColumn}.`] : []),
      ...(run.sampleMassG ? [`Sample mass (g): ${run.sampleMassG}.`] : []),
      ...(run.molarMass ? [`Molar mass (g/mol): ${run.molarMass}.`] : []),
      `Temperature-independent term χ₀ fitted: ${run.includeChi0 ? "yes" : "no"}.`,
    ],
    warnings: warning ? [warning] : [], notes: notes ? [notes] : [],
    source: { name: run.sourceName }, draft: curieWeissFigure(output, name), datasetId: run.sourceId,
    figureCaption: "Inverse susceptibility against temperature with the Curie-Weiss fit.",
    refs: [{ kind: "dataset", id: run.sourceId, name: run.sourceName }, ...(output ? [{ kind: "dataset", id: output.id, name: output.name }] : [])],
  };
}
