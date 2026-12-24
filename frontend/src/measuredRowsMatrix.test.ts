// The rows of a sheet that are not measurements, against the tools that read rows: whatever put them there, a tool's answer on the
// sheet must be its answer on a clean sheet that holds only the measured rows. The junk rows carry 1e6, so one of them counted
// anywhere changes every result. What the tools share is checked where the request leaves the app: the same request is the same
// answer. The backend's own reading of blank rows is in tests/test_rows_not_measured.py.

import { describe, expect, it } from "vitest";

import { worksheetTableWire } from "./components/Stage/worksheet/worksheetTable";
import { allRows, withoutFiltered } from "./commands/worksheetExportRows";
import { groupsForOneway } from "./components/workshops/fityx/runLeg";
import { seriesFor } from "./components/workshops/peaks/batchIntegrate";
import { peakInputs } from "./components/workshops/peaks/peakInputs";
import { tabulateView } from "./components/workshops/tabulate/tabulateRange";
import { resolveAnalysisInputs, ROW_POLICY } from "./lib/analysisInputs";
import { dropGapRows } from "./lib/api/finitePairs";
import { withMask } from "./lib/cellMask";
import { buildFitModelBody } from "./lib/fitModel";
import { selectedFitData } from "./lib/fitselection";
import { frequencyTable } from "./lib/frequencyCount";
import { measuredAnalysisData } from "./lib/measuredCut";
import { listwiseComplete } from "./lib/multivar";
import { buildWide } from "./lib/pivotSheet";
import { excludedSet, originExclusionPatch } from "./lib/rowstate";
import { rangedInput } from "./lib/signalRange";
import { buildTestRequest, DEFAULT_PARAMS, DEFAULT_SELECTION, type TestSelection } from "./lib/statsTests";
import { testRowsOf } from "./lib/spcSubgroupRows";
import { computeStats, tabulate } from "./lib/tabulate";
import { rowsOf } from "./lib/transformRun";
import type { DataStruct, Dataset } from "./lib/types";

const JUNK = 1e6;
const N = 24;
const V = 0, W = 1, G = 2;
const row = (i: number): number[] => [10 + 3 * Math.sin(i / 2) + i / 10, 5 + Math.cos(i / 3), i % 2];
const cleanX = Array.from({ length: N }, (_, i) => i);
const data = (time: number[], values: number[][], metadata: Record<string, unknown> = {}, labels = ["V", "W", "G"]): DataStruct => ({
  time, values, labels, units: labels.map(() => ""), metadata,
});
const ds = (d: DataStruct, extra: Partial<Dataset> = {}): Dataset => ({ id: "s", name: "sheet", data: d, ...extra });
const clean = ds(data(cleanX, cleanX.map(row)));

/** The clean sheet with a junk row after rows 3, 10 and 17. */
const AFTER = [3, 10, 17];
const withRows = (junk: (x: number) => { x: number; v: number[] }): { time: number[]; values: number[][]; at: number[] } => {
  const time: number[] = [], values: number[][] = [], at: number[] = [];
  for (const i of cleanX) {
    time.push(i);
    values.push(row(i));
    if (!AFTER.includes(i)) continue;
    const j = junk(i + 0.5);
    at.push(time.length);
    time.push(j.x);
    values.push(j.v);
  }
  return { time, values, at };
};
const spoiled = withRows((x) => ({ x, v: [JUNK, JUNK, 1] }));
const blank = withRows((x) => ({ x, v: [NaN, NaN, NaN] }));

const SOURCES: Record<string, () => Dataset> = {
  "excluded rows": () => ds(data(spoiled.time, spoiled.values), { excludedRows: spoiled.at }),
  "filtered rows": () => ds(data(spoiled.time, spoiled.values), { filter: [{ col: W, kind: "range", max: 1e3 }] }),
  "blank rows": () => ds(data(blank.time, blank.values)),
  "padded rows": () => ds(data([...cleanX, NaN, NaN, NaN], [...cleanX.map(row), ...AFTER.map(() => [NaN, NaN, NaN])])),
  "masked cells": () => {
    const cells = spoiled.at.flatMap((r) => [V, W, G].map((col) => ({ row: r, col })));
    return ds(withMask(data(spoiled.time, spoiled.values), cells, true, 3).data);
  },
  "Origin masked rows": () => {
    const d = data(spoiled.time, spoiled.values, { origin_excluded_rows: spoiled.at });
    return ds(d, originExclusionPatch(d));
  },
  // V, W and G measured at the clean depths, Q at the depths between: the sheet holds V, W and G filled there.
  "SIMS filled rows": () =>
    ds(data(spoiled.time, spoiled.values.map((r, i) => [...r, spoiled.at.includes(i) ? 7 : NaN]),
      { parser_name: "import_sims", sims_own_depths: { V: cleanX, W: cleanX, G: cleanX, Q: spoiled.at.map((i) => spoiled.time[i]) } }, ["V", "W", "G", "Q"])),
};

/** As the wire sends it: NaN and undefined are null / absent. */
const wire = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
const inputs = (d: Dataset, yKeys: number[]) => {
  const r = resolveAnalysisInputs({ datasets: [d], activeId: d.id, yKeys, policy: ROW_POLICY.analysisSubset, noX: true, curveRows: null });
  if (!r.ok) throw new Error(r.reason);
  return r;
};
const column = (d: DataStruct, c: number): number[] => d.values.map((r) => r[c]).filter(Number.isFinite);
const test = (id: Parameters<typeof buildTestRequest>[0], cols: number[], sel: Partial<TestSelection>) => (d: Dataset) => {
  const input = inputs(d, cols);
  const built = buildTestRequest(id, input.data, { ...DEFAULT_SELECTION, ...sel }, { ...DEFAULT_PARAMS, more: { ...DEFAULT_PARAMS.more, margin: 1 } }, testRowsOf(input));
  if (!built.ok) throw new Error(built.error);
  return built.request;
};
/** Rows with a number in every column used: what the backend keeps of a request with blanks (tests/test_rows_not_measured.py). */
const complete = (d: DataStruct, cols: number[]): number[][] =>
  d.time.map((t, i) => [t, ...cols.map((c) => d.values[i][c])]).filter((r) => r.every(Number.isFinite));

const TOOLS: Record<string, (d: Dataset) => unknown> = {
  statistics: (d) => computeStats(column(measuredAnalysisData(d)!, V)),
  "t test": test("tost-two", [V, W], { x: V, y: W }),
  "t test by group": (d) => groupsForOneway(inputs(d, [V, G]).data, G, V),
  ANOVA: test("welch-anova", [V, G], { x: V, byCol: G, groupMode: "category" }),
  regression: test("regression-multi", [V, W], { x: V, cols: [W] }),
  "fit model": (d) => {
    const body = buildFitModelBody(inputs(d, [V, W]).data, { responseCol: V, terms: [[W]], kinds: {}, center: true }, String);
    return body.response.map((y, i) => [y, body.factors[0].values[i]]).filter((r) => r.every((v) => v !== null));
  },
  "curve fit": (d) => {
    const fit = selectedFitData(d, null, [V], null)!;
    const { x, y } = dropGapRows(fit.x, fit.y);
    return { x, y };
  },
  "peak fit": (d) => {
    const p = peakInputs(d, null, [V], null);
    return { x: p.x, y: p.y };
  },
  histogram: (d) => frequencyTable(column(inputs(d, [V]).data, V)),
  distribution: (d) => column(inputs(d, [V]).data, V),
  correlation: (d) => {
    const { data: r } = inputs(d, [V, W]);
    return listwiseComplete([V, W].map((c) => r.values.map((x) => x[c])));
  },
  pivot: (d) => {
    const wide = buildWide(rowsOf(d), { time: -1, key: { channel: G }, value: V, rule: "mean" });
    if ("error" in wide) throw new Error(wide.error);
    return [wide.data.time, wide.data.values, wide.data.labels];
  },
  tabulate: (d) => {
    const view = tabulateView(d, null, null).data!;
    return tabulate(view.values.map((r) => r[G]), view.values.map((r) => r[V]));
  },
  "control chart": test("control-chart", [V], { x: V }),
  integrate: (d) => {
    const { x, y } = seriesFor(d, { xLabel: null, yLabel: "V", xIndex: null, yIndex: V });
    return { x, y };
  },
  smooth: (d) => complete(rangedInput(d, undefined, 1, "range", [V]).input, [V]),
  FFT: (d) => complete(rangedInput(d, undefined, 4, "range", [V]).input, [V]),
  "analysis table": (d) => complete(rowsOf(d), [V, W, G]),
  "export, rows left out": (d) => {
    const rows = withoutFiltered(d, allRows(d).filter((r) => !excludedSet(d).has(r))).rows;
    const cells = worksheetTableWire(d, rows, false, false, true).map((c) => c.cells);
    return rows.map((_, i) => cells.slice(0, 4).map((c) => c[i])).filter((r) => r.every((v) => v !== null && v !== ""));
  },
};

/** Where the answer is not the clean sheet's on purpose, and what the app does instead. */
const INSTEAD: Record<string, "refuses" | "keeps the filled rows"> = {
  "SIMS filled rows / smooth": "refuses",
  "SIMS filled rows / FFT": "refuses",
  "SIMS filled rows / export, rows left out": "keeps the filled rows",
};

describe("a tool's answer on a sheet with rows that are not measurements is its answer on the measured rows", () => {
  for (const [tool, run] of Object.entries(TOOLS)) {
    it(`${tool}: the junk values would change the answer`, () => {
      expect(wire(run(ds(data(spoiled.time, spoiled.values))))).not.toEqual(wire(run(clean)));
    });
    for (const [source, sheet] of Object.entries(SOURCES)) {
      const instead = INSTEAD[`${source} / ${tool}`];
      it(`${source} / ${tool}${instead ? ` (${instead})` : ""}`, () => {
        if (instead === "refuses") expect(() => run(sheet())).toThrow(/measured|filled/i);
        else if (instead) expect((run(sheet()) as unknown[]).length).toBe(N + AFTER.length);
        else expect(wire(run(sheet()))).toEqual(wire(run(clean)));
      });
    }
  }
});
