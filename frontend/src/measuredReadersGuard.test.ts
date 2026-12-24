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
  | "draw" // draws a line from the view: it joins the measured points on screen and in an export
  | "exempt" // does not read values a filled row could change: the reason is the entry's text
  | "unchecked"; // not audited: the list is empty and must stay so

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

  "./components/workshops/waterfall/useWaterfall.ts": ["door", "waterfall preview, 3-D view and data exports (drawnRows)"],
  "./components/workshops/doe/DoeEffects.tsx": ["rows", "a designed experiment's runs: never a SIMS profile"],
  "./lib/hysteresisTrend.ts": ["rows", "the mean of a companion column that hardly changes (a filled value lies between its neighbours)"],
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

  // Draws a line from the view: a payload joins the element's measured points (bridgeUnmeasured / joinFilledRows) and an
  // export names the filled rows in `skip_rows` (or the backend reads sims_own_depths); each has a test in the lane's files.
  "./components/Stage/stackRows.ts": ["draw", "stack plots: useStackPayload joins the measured points (MultiPanelStage.simsRows.test)"],
  "./lib/animationFrames.ts": ["draw", "each frame's figure comes from buildFigureSpecFromDocument, which names the filled rows in skip_rows (measuredViews.test)"],
  "./lib/exportPageCommand.ts": ["draw", "page export datasets: spatialPanelFigure names the filled rows in skip_rows (measuredViews.test)"],
  "./lib/facet.ts": ["draw", "facet and x-break panels: facetPayloads / breakPayloads join the measured points (measuredPanels.test)"],
  "./lib/panelwindow.ts": ["draw", "overlay payload: a filled row is undefined, the line joins across it (measuredViews.test)"],
  "./lib/plotEncoding.ts": ["draw", "encoded plots: encodedSplit keeps an element's measured rows only, the export's backend reads sims_own_depths (measuredGraphBuilder.test, test_export_graph_encoding)"],
  "./store/viewAppliersRun.ts": ["draw", "facet by column and break at gaps build their panels through facetPayloads / breakCompositionFromData; the gap search reads the x column only"],
  "./lib/stackBoxRows.ts": ["rows", "names the sheet rows behind a stack panel's drawn points (a box selection)"],
  "./lib/polarFigureSpec.ts": ["door", "polar export: filledPositions names the filled rows in skip_rows"],
  "./components/workshops/graphbuilder/previewMarks.ts": ["door", "box and bar preview marks over blankFilledCells"],
  "./lib/axisScroll.ts": ["door", "axis scroll extents skip the rows filledPositions names"],

  // Changes the sheet: the output holds the measured cells only (filled ones blank) or keeps the record, or the run refuses.
  "./lib/transformResample.ts": ["whole", "the run refuses a SIMS element (computeResampleRanged -> rangedInput); resampleSource only seeds the panel's defaults (measuredTransforms.test)"],
  "./lib/transformFilled.ts": ["door", "what reshape, merge, algebra and clean do with filled cells (transformRun reads measuredAnalysisData); the SIMS tools keep the analysis rows and measure by sims_own_depths (measuredTransforms.test)"],
  "./store/textToColumnsRun.ts": ["rows", "adds columns and keeps every cell, the depths and sims_own_depths, so the filled rows stay named (measuredTransforms.test)"],

  // Does not care, and why.
  "./components/overlays/figuredialogs/SmithDialog.tsx": ["exempt", "reads the column list and labels only; the chart's points come from smithModel, which reads measuredRangedView (measuredViews.test)"],
  "./components/workshops/reflectivity/spinAsymmetry.ts": ["exempt", "spin asymmetry is reflectivity data, never a SIMS profile (no sims_own_depths record)"],
  "./lib/breakMarks.ts": ["exempt", "colour and size by a column: the scale limits come from a column whose filled rows lie between its measured values; the export computes the same range from the same sheet"],
  "./lib/plotEncodingScales.ts": ["exempt", "the gradient's scale limits: filled rows lie between measured values of the column, and calc.plotting_encoded.gradient_spec reads the same sheet"],
};

const code = (src: string) => src.split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join("\n");
const readers = () => Object.entries(modules).filter(([, src]) => /\b(analysis(Data|View)|rangedAnalysisView)\(/.test(code(src))).map(([p]) => p).sort();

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

  // The list above holds the callers of the analysis view; a tool that never calls it reads excluded, filtered and filled rows as
  // measurements, and was invisible here (rowSources.faults.test.tsx has the ones found).
  it("a tool window reads a whole column from the raw sheet only where that is the job", () => {
    const RAW: Record<string, string> = {
      "./components/workshops/curvefit/CurveFitBatchSection.tsx": "a level of the analysis view, already cut to its rows",
      "./components/workshops/curvefit/useCurveFitByLevel.ts": "a level of the analysis view, already cut to its rows",
      "./components/workshops/datafilter/useDataFilter.ts": "the filter's own limits come from every row it can keep or drop",
      "./components/workshops/magtools/useCurieWeiss.ts": "the resolver's rows (analysed)",
      "./components/workshops/magtools/useDemagCorrection.ts": "writes a column back, one value per sheet row",
    };
    const raw = /\.data\.values\.(map|filter|reduce|forEach|flatMap|some|every)\(|\bof [\w.!?]+\.data\.values\b/;
    const found = Object.keys(modules).filter((p) => /^\.\/components\/(workshops|Inspector)\//.test(p) && raw.test(code(modules[p])));
    expect(found.sort(), "read the column through measuredAnalysisData / measuredCut or the resolver").toEqual(Object.keys(RAW).sort());
  });

  it("the readers that took the raw sheet now name the door", () => {
    for (const path of [
      "./components/Inspector/StatsCard.tsx", "./components/Stage/useMapColumnPicks.ts", "./components/workshops/combinescans/useCombineScans.ts",
      "./components/Stage/statStageLevels.ts", "./components/Stage/statGroupSummary.ts",
    ]) expect(modules[path], path).toMatch(DOORS);
  });

  it("nothing is unchecked, and every entry says why", () => {
    expect(Object.entries(READERS).filter(([, [kind]]) => kind === "unchecked")).toEqual([]);
    for (const [path, [, reason]] of Object.entries(READERS)) expect(reason.length, path).toBeGreaterThanOrEqual(10);
  });
});
