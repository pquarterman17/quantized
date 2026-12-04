// A curve's own rows (audit row C61): the ONE resolver and what reads it. The same rows must reach the screen, the export and an
// analysis; a range past the end, inverted or empty, and hidden / excluded / filtered / sorted rows each have a case.

import { describe, expect, it } from "vitest";

import { analysisInputSummary, resolveAnalysisInputs, ROW_POLICY, type AnalysisInputsResolved } from "./analysisInputs";
import { analysisCurveRows, curveRowsLayoutRefusal, inSpan, plotCurveRows, resolveCurveRows, sanitizeCurveRows, shiftCurveRows, spanRows } from "./curveRows";
import { maskCurveRows, rowsSignature } from "./figureCurveRows";
import { selectedFitData } from "./fitselection";
import { portableStyle } from "./graphFormat";
import type { PlotPayload } from "./plotdata";
import { windowRows } from "./plotRowWindow";
import { shiftRangeForDelete, shiftRangeForInsert } from "./rowRange";
import { defaultPlotView } from "./plotview";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

const N = 10;
const sheet = (over: Partial<Dataset> = {}): Dataset => ({
  id: "d", name: "d.csv",
  data: {
    time: Array.from({ length: N }, (_v, i) => i),
    values: Array.from({ length: N }, (_v, i) => [100 + i, 200 + i]),
    labels: ["a", "b"], units: ["", ""], metadata: { x_column_name: "T" },
  },
  ...over,
});
const rowsOf = (i: AnalysisInputsResolved) => i.rowIds;
const ok = (v: ReturnType<typeof resolveAnalysisInputs>): AnalysisInputsResolved => { if (!v.ok) throw new Error(v.reason); return v; };

describe("the resolver", () => {
  it("rows are 0-based positions; the label is the worksheet's own 1-based numbering", () => {
    const s = resolveCurveRows({ from: 2, to: 5 }, null, N);
    expect([s.from, s.to, s.every, s.count, s.label, s.source]).toEqual([2, 5, 1, 4, "rows 3-6", "curve"]);
    expect(spanRows(s)).toEqual([2, 3, 4, 5]);
    expect(resolveCurveRows({ from: 3, to: 3 }, null, N).label).toBe("row 4");
  });
  it("every n-th counts from the first row of the span", () => {
    const s = resolveCurveRows({ from: 1, to: 8, every: 3 }, null, N);
    expect(spanRows(s)).toEqual([1, 4, 7]);
    expect(s.label).toBe("every 3rd row of rows 2-9");
    expect(resolveCurveRows({ every: 2 }, null, N).label).toBe("every 2nd row of rows 1-10");
  });
  it("past the end: `to` is clamped to the last row, `from` past the end holds nothing and says why", () => {
    expect(resolveCurveRows({ from: 7, to: 99 }, null, N).to).toBe(9);
    const gone = resolveCurveRows({ from: 12, to: 20 }, null, N);
    expect([gone.empty, gone.count, spanRows(gone)]).toEqual([true, 0, []]);
    expect(gone.refusal).toContain("beyond the worksheet's 10 rows");
    expect(inSpan(gone, 12)).toBe(false);
  });
  it("inverted, fractional, negative and empty records are not rows at all (never repaired)", () => {
    expect(sanitizeCurveRows({ from: 5, to: 2 })).toBeUndefined();
    expect(sanitizeCurveRows({ from: 1.5 })).toBeUndefined();
    expect(sanitizeCurveRows({ from: -1 })).toBeUndefined();
    expect(sanitizeCurveRows({ every: 1 })).toBeUndefined();
    expect(sanitizeCurveRows({})).toBeUndefined();
    expect(sanitizeCurveRows("x")).toBeUndefined();
    expect(sanitizeCurveRows({ from: 2, every: 4, extra: 1 })).toEqual({ from: 2, every: 4 });
  });
  it("a curve with no rows of its own takes the plot window when it fits, else every row (as the plot always did)", () => {
    expect(resolveCurveRows(undefined, { from: 2, to: 4 }, N)).toMatchObject({ source: "window", from: 2, to: 4 });
    expect(resolveCurveRows(undefined, { from: 2, to: 40 }, N).source).toBe("all");
    expect(resolveCurveRows({ from: 6 }, { from: 2, to: 4 }, N)).toMatchObject({ source: "curve", from: 6, to: 9 }); // its own wins
  });
  it("the layout that draws every row of its panels refuses, so nothing reads stored rows there", () => {
    const flat = defaultPlotView();
    expect(curveRowsLayoutRefusal(flat)).toBeNull();
    expect(curveRowsLayoutRefusal({ ...flat, facetKey: 1 })).toContain("faceted");
    expect(curveRowsLayoutRefusal({ ...flat, statMode: true })).toContain("statistics");
    expect(plotCurveRows("d", { 0: { rows: { from: 1 } } }, "faceted")).toBeNull();
  });
});

describe("insert and delete above the range", () => {
  it("rows inserted above move it, inside make it grow, after leave it; an open end stays open", () => {
    const up = (r: Parameters<typeof shiftCurveRows>[0]) => shiftCurveRows(r, (x) => shiftRangeForInsert(x, 2, 3));
    expect(up({ from: 4, to: 6 })).toEqual({ from: 7, to: 9 });
    expect(up({ from: 1, to: 6 })).toEqual({ from: 1, to: 9 });
    expect(shiftCurveRows({ from: 1, to: 6 }, (x) => shiftRangeForInsert(x, 8, 3))).toEqual({ from: 1, to: 6 });
    expect(up({ from: 4 })).toEqual({ from: 7 });
    expect(up({ from: 4, every: 2 })).toEqual({ from: 7, every: 2 });
  });
  it("rows deleted above move it; all of its rows deleted clears it (never widened silently)", () => {
    const del = (r: Parameters<typeof shiftCurveRows>[0], rows: number[]) => shiftCurveRows(r, (x) => shiftRangeForDelete(x, new Set(rows)));
    expect(del({ from: 4, to: 6 }, [0, 1])).toEqual({ from: 2, to: 4 });
    expect(del({ from: 4, to: 6 }, [4])).toEqual({ from: 4, to: 5 });
    expect(del({ from: 4, to: 6 }, [4, 5, 6])).toBeUndefined();
    expect(del({ from: 4 }, [4])).toEqual({ from: 4 }); // "row 5 to the end" starts at the next row
  });
});

describe("the screen: the drawn payload", () => {
  const payload = (): PlotPayload => ({
    data: [Array.from({ length: N }, (_v, i) => i), Array.from({ length: N }, (_v, i) => 100 + i), Array.from({ length: N }, (_v, i) => 200 + i)] as unknown as PlotPayload["data"],
    series: [{ label: "a", unit: "", axis: 0 }, { label: "b", unit: "", axis: 0 }], xLabel: "T", xUnit: "",
  } as PlotPayload);
  const col = (p: PlotPayload, i: number) => Array.from(p.data[i] as ArrayLike<number | null>);
  it("each curve hides the rows outside ITS span, the others draw theirs, and a row nobody draws loses its x", () => {
    const out = windowRows(payload(), null, N, [{ from: 1, to: 3 }, { from: 6, every: 2 }]);
    expect(col(out, 1).map((v) => v != null)).toEqual([false, true, true, true, false, false, false, false, false, false]);
    expect(col(out, 2).map((v) => v != null)).toEqual([false, false, false, false, false, false, true, false, true, false]);
    // x stays where some curve has its first-to-last rows (rows 7 and 9 are skipped by curve 2's "every 2nd", inside its span)
    expect(col(out, 0).map((v) => v != null)).toEqual([false, true, true, true, false, false, true, true, true, true]);
    // a skipped row inside the span is `undefined` (the line joins across it); outside the span it is `null` (the line ends)
    expect(col(out, 2).slice(6, 10)).toEqual([206, undefined, 208, undefined]);
    expect(col(out, 2)[5]).toBeNull();
  });
  it("a curve with no rows of its own is drawn through the plot window, and the other keeps its own (its own wins)", () => {
    const out = windowRows(payload(), { from: 0, to: 2 }, N, [undefined, { from: 7 }]);
    expect(col(out, 1).map((v) => v != null)).toEqual([true, true, true, false, false, false, false, false, false, false]);
    expect(col(out, 2).map((v) => v != null)).toEqual([false, false, false, false, false, false, false, true, true, true]);
  });
  it("the grey companion and the selection brush of a curve follow that curve; a fit overlay follows the window", () => {
    const p = payload();
    p.data = [...p.data, p.data[1], p.data[2], p.data[1]] as unknown as PlotPayload["data"]; // companions of a and b, then an overlay
    p.series = [...p.series, { label: "a (excluded)", unit: "", axis: 0, muted: true }, { label: "b (excluded)", unit: "", axis: 0, muted: true }, { label: "fit", unit: "", axis: 0 }];
    const out = windowRows(p, null, N, [{ from: 1, to: 2 }, undefined]);
    expect(col(out, 3).filter((v) => v !== null)).toHaveLength(2); // a's companion: rows 2-3 only
    expect(col(out, 4).filter((v) => v !== null)).toHaveLength(N); // b has no rows of its own
    expect(col(out, 5).filter((v) => v !== null)).toHaveLength(N); // the overlay has no window here
  });
  it("no curve rows: the plot window behaves exactly as before (same function, same result)", () => {
    const a = windowRows(payload(), { from: 2, to: 4 }, N);
    const b = windowRows(payload(), { from: 2, to: 4 }, N, [undefined, undefined]);
    expect(col(a, 0)).toEqual(col(b, 0));
    expect(col(a, 1)).toEqual(col(b, 1));
  });
});

describe("the export", () => {
  const view = (rows: Record<number, { rows?: { from?: number; to?: number; every?: number } }>) => ({ ...defaultPlotView(), seriesStyles: rows, yKeys: [0, 1] });
  it("blanks each limited curve's own column outside its rows and cuts nothing", () => {
    const d = sheet().data;
    const out = maskCurveRows(view({ 0: { rows: { from: 2, to: 4 } } }), d);
    expect(out.time).toHaveLength(N);
    expect(out.values.map((r) => r[0])).toEqual([Number.NaN, Number.NaN, 102, 103, 104, Number.NaN, Number.NaN, Number.NaN, Number.NaN, Number.NaN]);
    expect(out.values.map((r) => r[1])).toEqual(d.values.map((r) => r[1])); // the other curve keeps every row
    expect(maskCurveRows(view({}), d)).toBe(d);
  });
  it("refuses a limited column that is also an error bar, X, colour or size source, and a layout that does not read rows", () => {
    const d = sheet().data;
    expect(() => maskCurveRows({ ...view({ 1: { rows: { from: 1 } } }), errKeys: { 0: 1 } }, d)).toThrow(/also an X, error/);
    expect(() => maskCurveRows({ ...view({ 0: { rows: { from: 1 } } }), facetKey: 1 }, d)).toThrow(/faceted/);
    expect(() => maskCurveRows(view({ 0: { rows: { from: 20 } } }), d)).toThrow(/beyond the worksheet/);
  });
});

describe("analyses read the same rows", () => {
  const live = (rows: { from?: number; to?: number; every?: number }, channel = 0) => ({ datasetId: "d", byChannel: { [channel]: rows } });
  it("a fit-style input on a limited curve reads exactly its rows; hidden, excluded and filtered rows inside the span stay out", () => {
    const ds = sheet({ excludedRows: [3], filter: [{ col: 0, kind: "range", max: 107 }] });
    const i = ok(resolveAnalysisInputs({ datasets: [ds], activeId: "d", yKeys: [0], policy: ROW_POLICY.analysisView, curveRows: live({ from: 2, to: 9 }) }));
    expect(rowsOf(i)).toEqual([2, 4, 5, 6, 7]); // 3 excluded, 8 and 9 filtered out
    expect(i.curveRows?.label).toBe("rows 3-10");
    expect(analysisInputSummary(i)).toContain("curve rows 3-10");
  });
  it("another column, another worksheet, or no plot reads every row; a recorded replay ignores the plot", () => {
    const ds = sheet();
    const all = (curveRows: ReturnType<typeof live> | null, yKeys = [1]) => rowsOf(ok(resolveAnalysisInputs({ datasets: [ds], activeId: "d", yKeys, policy: ROW_POLICY.analysisView, curveRows })));
    expect(all(live({ from: 4 }, 0))).toHaveLength(N);
    expect(all(null, [0])).toHaveLength(N);
    expect(all({ datasetId: "other", byChannel: { 0: { from: 4 } } }, [0])).toHaveLength(N);
  });
  it("sorting leaves the positions where they are: the same positions, now other observations", () => {
    const ds = sheet();
    const sorted: Dataset = { ...ds, data: { ...ds.data, time: [...ds.data.time].reverse(), values: [...ds.data.values].reverse() } };
    const a = ok(resolveAnalysisInputs({ datasets: [sorted], activeId: "d", yKeys: [0], policy: ROW_POLICY.analysisView, curveRows: live({ from: 0, to: 1 }) }));
    expect(rowsOf(a)).toEqual([0, 1]);
    expect(a.data.time).toEqual([9, 8]);
  });
  it("two response columns with different rows refuse (one row set per run); a range past the end refuses", () => {
    const two = { datasetId: "d", byChannel: { 0: { from: 1 }, 1: { from: 3 } } };
    const r = resolveAnalysisInputs({ datasets: [sheet()], activeId: "d", yKeys: [0, 1], policy: ROW_POLICY.analysisView, curveRows: two });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toContain("different rows");
    const past = resolveAnalysisInputs({ datasets: [sheet()], activeId: "d", yKeys: [0], policy: ROW_POLICY.analysisView, curveRows: live({ from: 30 }) });
    expect(!past.ok && past.reason).toContain("beyond the worksheet");
    expect(analysisCurveRows(two, "d", [1], N).span?.from).toBe(3);
  });
  it("a tool that reads every row says the curve's rows are not applied", () => {
    const i = ok(resolveAnalysisInputs({ datasets: [sheet()], activeId: "d", yKeys: [0], policy: ROW_POLICY.fullWorksheet, curveRows: live({ from: 4 }) }));
    expect(i.rowCount).toBe(N);
    expect(i.curveRows).toBeNull();
    expect(i.curveRowsIgnored?.label).toBe("rows 5-10");
  });
  it("a fit reads the rows drawn and records them; one that cannot lay its result on them refuses; a replay ignores the plot", () => {
    const ds = sheet();
    useApp.setState({ activeId: "d", datasets: [ds], seriesStyles: { 0: { rows: { from: 2, to: 5 } } } });
    const read = selectedFitData(ds, null, [0], null, undefined, "read");
    expect(read?.sourceRows).toEqual([2, 3, 4, 5]);
    expect(read?.y).toEqual([102, 103, 104, 105]);
    expect(selectedFitData(ds, null, [0], null)).toBeNull(); // the default refuses
    expect(selectedFitData(ds, null, [0], null, undefined, "none")?.y).toHaveLength(N);
    useApp.setState({ seriesStyles: {} });
    expect(selectedFitData(ds, null, [0], null)?.y).toHaveLength(N);
  });
});

describe("what does not carry a curve's rows", () => {
  it("Copy format and Paste format leave them out (they are one sheet's positions)", () => {
    expect(portableStyle({ width: 2, rows: { from: 1, to: 4 } })).toEqual({ width: 2 });
    expect(portableStyle({ rows: { from: 1 } })).toBeNull();
  });
});

describe("the preview's cache key", () => {
  it("changes with the plot window and with a curve's rows, so a stale wire dataset is never reused", () => {
    const base = { rowRange: undefined, seriesStyles: {} } as Parameters<typeof rowsSignature>[0];
    const sig = (over: Partial<typeof base>) => rowsSignature({ ...base, ...over });
    expect(new Set([sig({}), sig({ rowRange: { from: 1, to: 4 } }), sig({ seriesStyles: { 0: { rows: { from: 2 } } } }), sig({ seriesStyles: { 0: { rows: { from: 3 } } } }), sig({ seriesStyles: { 1: { rows: { from: 2 } } } })]).size).toBe(5);
    expect(sig({ seriesStyles: { 0: { width: 2 } } })).toBe(sig({})); // a style edit that is not rows keeps the cached dataset
  });
});
