// The table of components/workshops/pipeline/replayParity.test.ts and tests/test_replay_parity.py: every step the
// app records, run four ways (the app's action, its replay, `qz run`, the exported script) on the same data and
// then on a second file. A NEW STEP KIND, TRANSFORM OP OR RECORDED `qz.` LINE FAILS THE COVERAGE TEST: add a case
// to CASES (record it through the store action that records it), or name it in EXEMPT with why it cannot be one.

import { resetCorrectionsRunForTests } from "../store/corrections";
import { useApp } from "../store/useApp";

/** `name (unit)` headers, as the importer reads them. `M_err` is seeded as M's error bars. */
const csv = (header: string, n: number, row: (i: number) => (number | string)[]): string =>
  `${header}\n${Array.from({ length: n }, (_, i) => row(i).join(",")).join("\n")}\n`;

// X is not sorted (two rows swapped); M has a gap.
const x = (i: number): number => (i === 3 ? 4 : i === 4 ? 3 : i);
const m = (i: number): number | string => (i === 6 ? "" : 2 + 1.5 * x(i) + 0.25 * ((i * 7) % 5));
const t = (i: number): number => 300 - 2 * x(i) + (i % 3);
const e = (i: number): number => 0.1 + 0.01 * i;

export const FILES = {
  a: csv("x (s),M (emu),T (K),M_err (emu)", 12, (i) => [x(i), m(i), t(i), e(i)]),
  /** Another length, the same layout. */
  b: csv("x (s),M (emu),T (K),M_err (emu)", 15, (i) => [x(i), m(i), t(i) + 7, e(i)]),
  /** Two columns in another order. */
  swapped: csv("x (s),T (K),M (emu),M_err (emu)", 12, (i) => [x(i), t(i), m(i), e(i)]),
  /** A column of its own after the recorded ones. */
  wider: csv("x (s),M (emu),T (K),M_err (emu),V (V)", 12, (i) => [x(i), m(i), t(i), e(i), 1000 + i]),
  bg: csv("x (s),bg (emu)", 6, (i) => [i * 3, 0.5 + 0.1 * i]),
};
export type FileName = keyof typeof FILES;

export interface ParityCase {
  id: string;
  /** Perform the steps on the active dataset "in" through the actions that record them. */
  record: () => Promise<void>;
  /** Rows excluded on the recording sheet (app state, not a step). */
  excluded?: number[];
  /** `qz run` refuses it with this reason, and the script marks it NOT REPRODUCED. */
  appOnly?: RegExp;
  /** Second files, besides the recording one. */
  also?: FileName[];
}

const app = () => useApp.getState();
const must = (ok: boolean): void => {
  if (!ok) throw new Error(`the action was refused: ${app().status}`);
};

const formula = async (name: string, expr: string) => must(app().addFormula("in", name, expr));
const correct = async (params: Record<string, unknown>, bg?: { datasetId: string; interp: string }) => {
  resetCorrectionsRunForTests();
  must((await app().applyCorrections("in", params, bg)) === true);
};
const transform = async (p: Record<string, unknown>) => {
  const { runTransform, transformParamsOf } = await import("../lib/transformRun");
  await runTransform(useApp.getState, transformParamsOf(p), "in");
};
const fit = async (rows: { name: string; start: string; fixed?: boolean }[] = [], activeId = "in") => {
  const { fitOnce } = await import("../components/workshops/curvefit/curveFitRun");
  const model = { name: "Linear", category: "Polynomial", paramNames: ["a", "b"], nParams: 2, p0: [1, 0], lb: [null, null], ub: [null, null] };
  const paramRows = model.paramNames.map((name) => {
    const r = rows.find((q) => q.name === name);
    return { name, start: r?.start ?? "", min: "", max: "", fixed: r?.fixed ?? false };
  });
  await fitOnce({ activeId, modelName: "Linear", model, paramRows, weightingFor: () => ({ mode: "none" }), onFitted: () => {}, setWeightNote: () => {} });
};

export const CASES: ParityCase[] = [
  {
    id: "formula columns",
    record: async () => {
      await formula("ratio", "A / B + x");
      await formula("sq", "D^2 - sqrt(abs(A))");
    },
    also: ["b", "swapped", "wider"],
  },
  {
    id: "corrections with error bars, a formula recomputed on top, then a fit",
    record: async () => {
      await formula("twice", "A * 2");
      await correct({ xOff: 0.5, yOff: 0.25, yScale: 2, bgSlope: 0.1, bgInt: 0.3, xTrimMin: 1, smoothEnabled: true, smoothWindow: 1, smoothMethod: "moving" });
      await fit();
    },
    also: ["b", "swapped", "wider"],
  },
  {
    id: "background subtraction",
    record: () => correct({ yOff: 1 }, { datasetId: "bg", interp: "linear" }),
    also: ["b"],
  },
  {
    id: "corrections then reset",
    record: async () => {
      await correct({ yOff: 3, normMethod: "Peak (max=1)" });
      app().resetCorrections("in");
      await formula("s", "A + B");
    },
    also: ["b"],
  },
  { id: "fit with a held parameter and a typed start", record: () => fit([{ name: "a", start: "1.4", fixed: true }, { name: "b", start: "3" }]), also: ["b", "swapped"] },
  { id: "fit with rows excluded in the app", record: () => fit(), excluded: [5, 8] },
  { id: "median filter", record: () => transform({ op: "sigop", method: "median", channels: [0, 1], args: { window: 3 } }), also: ["b", "swapped"] },
  { id: "median filter over a row range", record: () => transform({ op: "sigop", method: "median", channels: [1], args: { window: 3 }, fitRange: { rows: [2, 9] } }), also: ["b"] },
  { id: "every third row", record: () => transform({ op: "sigop", method: "reduce-nth", channels: [0], args: { n: 3 } }), also: ["b"] },
  {
    id: "resample over an X range",
    record: () => transform({ op: "resample", mode: "n_points", nPoints: 5, method: "pchip", outOfRange: "nan", sortUnsorted: true, fitRange: { x: [1, 9] } }),
    also: ["b"],
  },
  { id: "fill missing", record: () => transform({ op: "fillmissing", method: "linear", channels: [0] }), appOnly: /fillmissing transform/, also: ["b", "swapped"] },
  { id: "standardize", record: () => transform({ op: "standardize", method: "zscore", channels: [1] }), appOnly: /standardize transform/ },
  { id: "remove duplicates", record: () => transform({ op: "dedupe", keys: [1], keep: "first" }), appOnly: /dedupe transform/ },
  { id: "transpose", record: () => transform({ op: "transpose" }), appOnly: /transpose transform/ },
  { id: "stack", record: () => transform({ op: "stack", channels: [0, 1] }), appOnly: /stack transform/ },
  {
    id: "a view change and a formula",
    record: async () => {
      app().setXScale("log");
      await formula("twice", "A * 2");
    },
    also: ["wider"], // no step reads the added column: the file keeps its own columns
  },
  {
    id: "every third row, a formula on the result, then a fit of it",
    record: async () => {
      await transform({ op: "sigop", method: "reduce-nth", channels: [0], args: { n: 3 } });
      const out = app().activeId!;
      must(app().addFormula(out, "s", "B * 2 + A"));
      useApp.setState({ yKeys: [3] });
      await fit([], out);
    },
    also: ["b", "swapped", "wider"],
  },
];

/** What a case covers is read off the steps it records; these are the ones no case records, and why. */
export const EXEMPT: Record<string, string> = {
  "kind:import": "the input slot: every case's file (tests/test_pipeline_round_trip.py records one)",
  "op:unstack": "app-only transform, refused headless like transpose/stack",
  "op:join": "needs a second dataset: refused headless (recipe_run), replay covered by executeSteps.transform.test.ts",
  "op:merge": "needs a second dataset: refused headless; executeSteps.transform.test.ts",
  "op:algebra": "needs a second dataset: refused headless; pipelineComplexRoundTrip.test.ts",
  "op:split": "app-only; executeSteps.transform.test.ts, pipelineSplitByName.test.tsx",
  "op:spectrogram": "app-only; lib/transformSpectrogram tests",
  "op:sims": "app-only; executeSteps.sims.test.ts",
  "op:simscompare": "app-only; executeSteps.sims.test.ts",
  "op:simsalign": "app-only; executeSteps.sims.test.ts",
  "op:average": "needs a second dataset: refused headless",
  "op:combine": "needs a second dataset: refused headless",
  "op:signal": "app-only; signal recipe tests",
  "op:promote": "app-only, edits metadata columns in place; lib/metadataRun tests",
  "op:metaclean": "app-only, edits metadata in place; lib/metadataRun tests",
};

/** Recorded `ui` lines: none replays headless or in a batch. The script stops at every one that is not view-only
 *  (lib/pipeline.ts VIEW_ONLY); `qz run` warns (recipe_run). */
export const UI_LINES = [
  "addColumn", "applyFigure", "applyCorrections", "breakAtGaps", "deleteRows", "detachMirror", "editColumn", "facetByColumn",
  "fit", "freezeCopy", "import", "importAppended", "insertColumn", "insertIntoSimilarSheets", "insertRows", "moveColumn",
  "openFigureDocInWindow", "pasteData", "pivot", "plotInNewWindow", "protectSheet", "recode", "reimportDataset",
  "resetCorrections", "setCells", "setChannelRole", "setChannelType", "setGroupKey", "setPlotTitle", "setShowGrid",
  "setWaterfall", "setXKey", "setXScale", "setYKeys", "setYScale", "sortRows", "sortRowsBy", "transform", "unpivot",
  "unprotectSheet", "fitEquation", "setCell", "setCategoricalCell", "createDerivedWorksheet", "createSpectralWorksheet",
  "moveRows", "setY2Keys", "deleteColumns",
];
