// Film thickness (XRD FFT) window: what "Add to report" sends (pure). Rows and labels are
// FftThicknessSection's own; the figure is the fringe spectrum the window's "→ Library" would write.

import { defaultPlotView } from "../../../lib/plotview";
import { REPORT_COLOR } from "../../../lib/windowReportColors";
import type { FftThicknessResult } from "../../../lib/reductionTypes";
import type { StatisticalResultFigureDraft } from "../../../lib/statisticalResultFigures";
import type { WindowReportRow } from "../../../lib/windowReport";
import type { WindowReportSource } from "../../../store/windowReportSend";
import { valueWithError } from "../../../lib/fitTableLayer";
import { withMarkSeries } from "../../../lib/windowReportMarks";
import { thicknessSpectrumData } from "./thicknessSpectrumData";
import { FFT_X_AXES, type FftXAxis } from "./xAxisKind";
import type { FftThicknessSettings } from "./reductionRequests";

export const FFT_SIDE_WORDS = { low: "below the peaks", high: "above the peaks", between: "between the peaks", all: "in the whole range" } as const;

const plain = (v: number, sig = 3): number => Number(v.toPrecision(sig));

export function fftThicknessRows(result: FftThicknessResult): WindowReportRow[] {
  return [
    { name: "Thickness", value: result.thickness_nm, error: result.uncertainty_nm, unit: "nm" },
    ...(result.uncertainty_note ? [{ name: "Note", value: result.uncertainty_note }] : []),
    ...(result.refraction?.note ? [{ name: "Refraction", value: result.refraction.note }] : []),
    ...(result.min_resolvable_nm == null || result.max_resolvable_nm == null ? [] : [{
      name: "Resolvable range",
      value: `${plain(result.min_resolvable_nm)} to ${plain(result.max_resolvable_nm)} nm (2π/Q range to π/dQ)`,
    }]),
    ...(result.flanks ?? []).map((f): WindowReportRow => f.ok && f.thickness_nm != null
      ? { name: `Fringes ${FFT_SIDE_WORDS[f.side]}`, value: f.thickness_nm, error: f.error_nm, unit: "nm" }
      : { name: `Fringes ${FFT_SIDE_WORDS[f.side]}`, value: `not used: ${f.why || "no clear fringes"}` }),
    { name: "Points used", value: result.n_points },
  ];
}

export interface FftReportInput {
  result: FftThicknessResult;
  sourceId: string;
  sourceName: string;
  channel: string;
  xAxis: FftXAxis | null;
  settings: FftThicknessSettings;
}

export function fftThicknessReportSource(i: FftReportInput): WindowReportSource {
  const { result: r, settings: s } = i;
  const axis = i.xAxis ?? "two_theta_deg";
  const axisLabel = FFT_X_AXES.find((a) => a.value === axis)?.label ?? axis;
  const name = `Film thickness (FFT) - ${i.sourceName}`;
  const data = thicknessSpectrumData(r.thickness_axis, r.fft_magnitude, { reduction: "fft-thickness", thickness_nm: r.thickness_nm });
  const draft: StatisticalResultFigureDraft = {
    key: "fft-thickness", name, description: "FFT magnitude of the fringes against thickness.", data, mark: "line",
    view: { ...defaultPlotView(), plotTitle: name, xAxisLabel: "Thickness (nm)", yAxisLabel: "FFT magnitude (arb. units)", xKey: null, yKeys: [0], showLegend: false, seriesStyles: { 0: { width: 2, marker: false, color: REPORT_COLOR.data, explicit: true } } },
  };
  const range = s.twoThetaMin == null && s.twoThetaMax == null ? "the whole scan"
    : `${s.twoThetaMin ?? "start"} to ${s.twoThetaMax ?? "end"} (${axisLabel})`;
  // The window's result mark: the peak at the thickness, labelled as the window prints it, the ± as a bar.
  const at = r.thickness_axis.reduce((best, x, k) => (Math.abs(x - r.thickness_nm) < Math.abs(r.thickness_axis[best]! - r.thickness_nm) ? k : best), 0);
  const marked = withMarkSeries(draft, [{
    label: `Thickness = ${valueWithError(r.thickness_nm, r.uncertainty_nm)} nm`, color: REPORT_COLOR.fit,
    points: [{ x: r.thickness_nm, y: r.fft_magnitude[at] ?? Number.NaN, xErr: r.uncertainty_nm }],
  }]);
  return {
    title: name, window: "fft-thickness", rows: fftThicknessRows(r),
    settings: [
      `Film thickness from the periodicity of the fringes (Fourier transform) of the "${i.channel}" channel.`,
      `X axis: ${axisLabel}.${axis === "two_theta_deg" ? ` Wavelength (Å): ${s.wavelength}.` : ""} Range: ${range}. Max thickness (nm): ${s.maxThicknessNm}. Window: ${s.windowFn}.`,
    ],
    warnings: [], source: { name: i.sourceName, rows: `${r.n_points} points used.` },
    draft: marked, datasetId: i.sourceId, figureCaption: "FFT spectrum of the fringes; the peak is the film thickness.",
    refs: [{ kind: "dataset", id: i.sourceId, name: i.sourceName }],
  };
}
