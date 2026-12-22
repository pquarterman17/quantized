// Who reads a worksheet's rows through the analysis view (`analysisData` / `analysisView`), and how each keeps a SIMS element's
// FILLED rows out of its numbers. A SIMS element is measured at depths of its own; the rows between them are filled on a line so
// the elements can share one sheet (lib/measuredRows). A tool that reads a column's values must read them through the shared
// door (`measuredAnalysisData`, `measuredCut`, `measuredViewPositions`, the input resolver ...) or say why it need not.
//
// A new file that reads the analysis view fails here until it is listed, on purpose: pick the right kind and a reason. The
// "unchecked" list is a ratchet: it only shrinks.

import { describe, expect, it } from "vitest";

const modules = import.meta.glob(["./**/*.ts", "./**/*.tsx", "!./**/*.test.ts", "!./**/*.test.tsx", "!./test/**"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

type Kind =
  | "door" // reads values through the shared door (the source must name one of DOORS)
  | "rows" // reads row identity, counts, columns, categories or fingerprints, or values a filled row cannot change
  | "whole" // reads whole columns row for row: refuses a SIMS element (wholeColumnsRefusal) or leaves the filled rows in on purpose
  | "backend" // hands the sheet to a route that measures by the element's own depths (sims_own_depths)
  | "unchecked"; // not audited: listed in the lane's report

const DOORS = /measuredAnalysisData|measuredCut|measuredViewPositions|curvePointRows|resolveAnalysisInputs|resolveFitInputs|selectedFitData|blankFilledCells|filledPositions|wholeColumnsRefusal|useAnalysisInputs/;

const READERS: Record<string, [Kind, string]> = {
  "./lib/rowstate.ts": ["rows", "defines the analysis view (rows left out)"],
  "./lib/measuredCut.ts": ["door", "the shared door itself"],
  "./lib/polarRows.ts": ["door", "the polar canvas and export: filled rows named per curve (polarView)"],
  "./lib/analysisInputs.ts": ["door", "the resolver: measured rows under every row policy"],
  "./lib/fitselection.ts": ["door", "fit inputs through the resolver"],
  "./lib/fitTemplateReplay.ts": ["door", "template fit replay"],
  "./lib/quickfit.ts": ["door", "on-plot quick fit"],
  "./lib/signalRange.ts": ["door", "Signal Processing input: refuses a SIMS element"],
  "./lib/statsBatchColumns.ts": ["door", "statistics batch columns: refuses a SIMS element"],
  "./components/Stage/useStatRows.ts": ["door", "statistics plots read blank cells for filled rows"],
  "./components/workshops/curvefit/globalFitData.ts": ["door", "global fit members"],
  "./components/workshops/curvefit/useCurveFit.ts": ["door", "Curve Fit through selectedFitData"],
  "./components/workshops/curvefit/useModelsFit.ts": ["door", "model comparison through the resolver"],
  "./components/workshops/curvefit/useOdrFit.ts": ["door", "ODR fit through the resolver"],
  "./components/workshops/hysteresis/useHysteresis.ts": ["door", "hysteresis through the resolver"],
  "./components/workshops/peaks/batchIntegrate.ts": ["door", "batch integration"],
  "./components/workshops/peaks/peakInputs.ts": ["door", "peak tools"],
  "./components/workshops/peakwizard/peakBatchPrep.ts": ["door", "peak wizard batch"],
  "./components/workshops/pipeline/executeSteps.ts": ["door", "pipeline fit steps, the legacy {model}-only one included"],

  "./components/Stage/useFacetEncoding.ts": ["rows", "splits by a facet column's categories"],
  "./components/workshops/curvefit/useGlobalFit.ts": ["rows", "which channels are plotted (a list of columns)"],
  "./components/workshops/graphbuilder/encodingWellModel.ts": ["rows", "whether a column can facet (its categories)"],
  "./components/workshops/graphbuilder/facetGuard.ts": ["rows", "how many categories a column has"],
  "./lib/analysisResultFreshness.ts": ["rows", "a fingerprint of the rows read"],
  "./lib/analysisSelection.ts": ["rows", "row ids of a selection"],
  "./lib/fitResolution.ts": ["rows", "a fit's resolution column, aligned to the fit's own rows"],
  "./lib/fitResultInputs.ts": ["rows", "records the rows a result read"],
  "./lib/fitweights.ts": ["rows", "error-bar column aligned to the fit's own rows"],
  "./lib/peakAnalysisResult.ts": ["rows", "records the rows a result read"],
  "./lib/peakTableFreshness.ts": ["rows", "a fingerprint of the rows read"],
  "./lib/rangeColumnWrite.ts": ["rows", "writes a range back to its rows"],
  "./lib/rangedView.ts": ["rows", "narrows the view to a row range"],
  "./lib/readRowsView.ts": ["rows", "the rows a read-out names"],
  "./lib/resultInputsRecord.ts": ["rows", "records the rows a result read"],
  "./lib/rowsLeftOutLine.ts": ["rows", "counts the rows left out"],
  "./store/userParamActions.ts": ["rows", "orders curves by a parameter column"],

  "./components/workshops/signalprocessing/SigopBody.tsx": ["whole", "shows the rows the filter reads; the run refuses a SIMS element (rangedInput)"],
  "./components/workshops/signalprocessing/SpectrogramBody.tsx": ["whole", "the run refuses a SIMS element (rangedInput)"],
  "./components/workshops/signalprocessing/signalProcessingModel.ts": ["whole", "the run refuses a SIMS element (rangedInput)"],
  "./components/workshops/signalprocessing/useSpectrogramRun.ts": ["whole", "the run refuses a SIMS element (rangedInput)"],
  "./lib/signalRecipe.ts": ["whole", "a recipe replays whole columns; a SIMS element is refused where it is built"],

  "./lib/transformSims.ts": ["backend", "the SIMS tools hand the sheet and its sims_own_depths record to calc/sims_*"],

  // Not audited. Remove an entry when its reader is checked; never add one without a reason in the lane's report.
  "./components/Stage/stackRows.ts": ["unchecked", "stack plots"],
  "./components/overlays/figuredialogs/SmithDialog.tsx": ["unchecked", "Smith chart"],
  "./components/workshops/graphbuilder/previewMarks.ts": ["unchecked", "graph builder preview of box/bar marks"],
  "./components/workshops/reflectivity/spinAsymmetry.ts": ["unchecked", "owned by the reflectivity lane"],
  "./components/workshops/sheetstructure/PivotDialog.tsx": ["unchecked", "pivot dialog"],
  "./lib/animationFrames.ts": ["unchecked", "animation frames by a By column"],
  "./lib/axisScroll.ts": ["unchecked", "axis extents (a filled row lies between measured ones)"],
  "./lib/breakMarks.ts": ["unchecked", "colour/size by columns on a broken axis"],
  "./lib/exportPageCommand.ts": ["unchecked", "page export datasets (the figure spec names filled rows in skip_rows)"],
  "./lib/facet.ts": ["unchecked", "facet panels"],
  "./lib/panelwindow.ts": ["unchecked", "overlay payload"],
  "./lib/plotEncoding.ts": ["unchecked", "encoded plots"],
  "./lib/plotEncodingScales.ts": ["unchecked", "encoded plots"],
  "./lib/plotEncodingStat.ts": ["unchecked", "encoded box/violin"],
  "./lib/plotspec.ts": ["unchecked", "plot spec hints"],
  "./lib/sigSource.ts": ["unchecked", "p-value pairs of a significance sheet"],
  "./lib/transformResample.ts": ["unchecked", "resample reads every row (linear fill lies on the line between measured points)"],
  "./lib/transformRun.ts": ["unchecked", "reshape/merge/algebra transforms read every row"],
  "./store/pivotRun.ts": ["unchecked", "pivot"],
  "./store/textToColumnsRun.ts": ["unchecked", "text to columns"],
  "./store/viewAppliersRun.ts": ["unchecked", "view appliers"],
};
const UNCHECKED_CEILING = 22;

const code = (src: string) => src.split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join("\n");
const readers = () => Object.entries(modules).filter(([, src]) => /\banalysis(Data|View)\(/.test(code(src))).map(([p]) => p).sort();

describe("readers of the analysis view and how they keep filled SIMS rows out", () => {
  it("are exactly the classified ones", () => {
    expect(readers(), "a new reader of analysisData/analysisView: read values through lib/measuredCut (measuredAnalysisData, measuredCut) or the resolver, then list it").toEqual(Object.keys(READERS).sort());
  });

  it("every 'door' reader names the shared door in its source", () => {
    for (const [path, [kind]] of Object.entries(READERS)) if (kind === "door") expect(modules[path], path).toMatch(DOORS);
  });

  it("the tools that build a figure from the sheet read through the door", () => {
    for (const path of [
      "./components/workshops/pie/usePie.ts", "./components/workshops/ternary/useTernary.ts", "./components/workshops/ternary/auxFigureExport.ts",
      "./components/workshops/fieldplot/useFieldPlot.ts", "./components/workshops/plots2/usePlots2.ts", "./components/workshops/polarmap/usePolarMap.ts",
      "./components/workshops/byrun/usePlottedPair.ts", "./components/workshops/reductions/useFftThickness.ts", "./components/workshops/reductions/usePawley.ts",
      "./components/workshops/reductions/useReflectivityFft.ts", "./components/workshops/resample/ReduceXYSection.tsx", "./store/worksheetStatsRun.ts",
    ]) {
      expect(modules[path], path).toMatch(/measuredAnalysisData/);
      expect(code(modules[path]), `${path} reads the raw analysis view`).not.toMatch(/\banalysis(Data|View)\(/);
    }
  });

  it("the unchecked list only shrinks", () => {
    const n = Object.values(READERS).filter(([kind]) => kind === "unchecked").length;
    expect(n).toBeLessThanOrEqual(UNCHECKED_CEILING);
  });
});
