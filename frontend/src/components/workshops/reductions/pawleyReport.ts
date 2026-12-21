// Pawley window: what "Add to report" sends (pure). Rows and labels are PawleySection's own (a, b, c, the fixed
// angles, the three Rwp values, the search and the reflection count); the figure is the observed / model /
// background / residual pattern the window's "→ Library" would write.

import { defaultPlotView } from "../../../lib/plotview";
import { REPORT_COLOR } from "../../../lib/windowReportColors";
import type { PawleyResult } from "../../../lib/reductionTypes";
import type { StatisticalResultFigureDraft } from "../../../lib/statisticalResultFigures";
import type { WindowReportRow } from "../../../lib/windowReport";
import type { WindowReportSource } from "../../../store/windowReportSend";
import { PAWLEY_CENTERING_OPTIONS, PAWLEY_TIE_OPTIONS } from "./pawleyOptions";
import { pawleyModelOutput, type PawleyModelInput } from "./pawleyModelOutput";
import { pawleyVerdict } from "./pawleyInputs";

const pct = (v: number | null): number | string => (v == null ? "—" : 100 * v);

export function pawleyRows(r: PawleyResult, range: { min: number; max: number } | null): WindowReportRow[] {
  return [
    { name: "a", value: r.cell[0], unit: "Å" },
    { name: "b", value: r.cell[1], unit: "Å" },
    { name: "c", value: r.cell[2], unit: "Å" },
    { name: "α, β, γ (fixed)", value: `${r.cell[3]}°, ${r.cell[4]}°, ${r.cell[5]}°` },
    { name: "Rwp", value: pct(r.rwp), unit: "%" },
    { name: "Rwp (start)", value: pct(r.rwp_initial), unit: "%" },
    { name: "Rwp (background only)", value: pct(r.rwp_background), unit: "%" },
    ...(r.iterations == null ? [] : [{
      name: "Search",
      value: `${r.iterations} iterations${r.converged ? "" : " (limit reached)"}${r.start_searched ? "; from a rescaled start (your cell fitted worse)" : ""}`,
    }]),
    { name: "Reflections", value: range ? `${r.n_peaks} in ${range.min.toFixed(1)}–${range.max.toFixed(1)}°` : String(r.n_peaks) },
  ];
}

function pawleyDraft(f: PawleyModelInput, r: PawleyResult, name: string): StatisticalResultFigureDraft {
  const { data } = pawleyModelOutput(f, r);
  const unit = f.unit ? ` (${f.unit})` : "";
  return {
    key: "pawley", name, description: "Observed pattern (points), Pawley model, background and residual.",
    data, mark: "line",
    view: {
      ...defaultPlotView(), plotTitle: name, xAxisLabel: `${String(data.metadata.x_column_name)} (°)`, yAxisLabel: `Intensity${unit}`,
      xKey: null, yKeys: [0, 1, 2, 3], showLegend: true,
      seriesStyles: {
        0: { width: 0, marker: true, markerSize: 2, color: REPORT_COLOR.data, explicit: true },
        1: { width: 1.5, marker: false, color: REPORT_COLOR.fit, explicit: true },
        2: { width: 1, marker: false, color: REPORT_COLOR.other, explicit: true },
        3: { width: 1, marker: false, color: REPORT_COLOR.grey, explicit: true },
      },
    },
  };
}

export function pawleyReportSource(f: PawleyModelInput, r: PawleyResult, datasetId: string): WindowReportSource {
  const tie = PAWLEY_TIE_OPTIONS.find((o) => o.value === f.tie)?.label ?? f.tie;
  const centering = PAWLEY_CENTERING_OPTIONS.find((o) => o.value === f.symmetry)?.label ?? f.symmetry;
  const name = `Pawley refinement - ${f.sourceName}`;
  const verdict = pawleyVerdict(r, f.refineCell);
  return {
    title: name, window: "pawley",
    rows: pawleyRows(r, f.range),
    settings: [
      `Pawley refinement of the unit cell on the "${f.label}" channel.`,
      `Starting cell (Å, °): ${r.cell_initial.join(", ")}${f.startCellFrom ? ` (from ${f.startCellFrom.name}, ${f.startCellFrom.space_group})` : ""}.`,
      `Axes: ${tie}. Centering: ${centering}. Refine unit cell: ${f.refineCell ? "yes" : "no"}. Angles are held fixed.`,
      `Wavelength (Å): ${f.wavelength}. Profile FWHM (°): ${f.profileFwhm}.`,
    ],
    warnings: verdict ? [verdict] : [],
    source: { name: f.sourceName, rows: `${f.x.length} points of 2θ from ${f.range.min.toFixed(1)} to ${f.range.max.toFixed(1)}°.` },
    draft: pawleyDraft(f, r, name), datasetId,
    figureCaption: "Observed pattern, Pawley model, background and residual.",
    refs: [{ kind: "dataset", id: datasetId, name: f.sourceName }],
  };
}
