// Williamson-Hall window: what "Add to report" sends (pure). The rows, labels and sentences are the
// window's own (WilliamsonHallSection): grain size, microstrain, R², the peaks used, the cautions and
// the instrument-width note, plus the peak list, the settings and the fitted-line figure.

import { analysisResultFigureOf } from "./williamsonHallReportFigure";
import { INSTRUMENT_IN_QUADRATURE, NO_INSTRUMENT_WIDTH, williamsonHallWarnings } from "../../../lib/williamsonHallWarnings";
import { williamsonHallInWindow, williamsonHallWindowSummary, williamsonHallWindowText } from "../../../lib/williamsonHallWindow";
import type { WilliamsonHallRecipe } from "../../../lib/williamsonHallRecipe";
import type { WilliamsonHallResult } from "../../../lib/reductionTypes";
import type { Dataset } from "../../../lib/types";
import type { WindowReportSource } from "../../../store/windowReportSend";

export function williamsonHallReportSource(
  source: Dataset, recipe: WilliamsonHallRecipe, result: WilliamsonHallResult, fittedSource: string | null,
): WindowReportSource {
  const used = williamsonHallInWindow(recipe.rows, recipe.twoThetaWindow);
  const window = recipe.twoThetaWindow;
  const peaksSummary = williamsonHallWindowSummary(used.length, recipe.rows.length, window);
  const warnings = williamsonHallWarnings(used, result, recipe.instrumentalBroadeningDeg);
  const note = recipe.instrumentalBroadeningDeg > 0 ? INSTRUMENT_IN_QUADRATURE : NO_INSTRUMENT_WIDTH;
  return {
    title: `Williamson-Hall - ${source.name}`,
    window: "williamson-hall",
    rows: [
      { name: "Grain size", value: result.grain_size_nm == null ? "undefined (intercept ≤ 0)" : result.grain_size_nm, unit: "nm" },
      { name: "Microstrain", value: result.microstrain },
      { name: "R²", value: result.r2 },
      ...(window ? [{ name: "Peaks used", value: peaksSummary }] : []),
    ],
    tables: [{
      caption: "Peaks entered (2θ and FWHM in degrees)",
      columns: window ? ["2θ (°)", "FWHM (°)", "in fit"] : ["2θ (°)", "FWHM (°)"],
      rows: recipe.rows.map((r) => (window ? [r.twoTheta, r.fwhm, used.includes(r) ? "yes" : "no"] : [r.twoTheta, r.fwhm])),
    }],
    settings: [
      `Williamson-Hall fit of β cos θ against 4 sin θ, unweighted.`,
      `Wavelength (Å): ${recipe.wavelengthA}. K factor: ${recipe.kFactor}. Instrument broadening (°): ${recipe.instrumentalBroadeningDeg}.`,
      window ? `2θ window (°): ${williamsonHallWindowText(window)}.` : "2θ window: all peaks.",
      ...(fittedSource ? [fittedSource] : ["Peaks typed in by hand."]),
    ],
    warnings,
    notes: [note],
    source: { name: source.name },
    draft: analysisResultFigureOf(source, recipe, result),
    datasetId: source.id,
    figureCaption: "Williamson-Hall plot: β cos θ against 4 sin θ with the fitted line.",
    refs: [{ kind: "dataset", id: source.id, name: source.name }],
  };
}
