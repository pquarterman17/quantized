// "Hide filtered rows on the plot" (the Data filter's tick, `Dataset.filterHide`; plan item 55, audit row C62).
// Off = today, byte for byte; on = the rows the FILTER drops are drawn nowhere (not even grey) while the rows the
// user EXCLUDED stay as the preference says; analysis reads the same rows either way.

import { describe, expect, it } from "vitest";

import { withExcludedGhosts } from "./excludedRowsExport";
import { facetSlices } from "./facet";
import { greyFacetPanels } from "./facetExcluded";
import type { FigureSpec } from "./api/figures";
import { analysisView, droppedRows, hiddenOnPlot } from "./rowstate";
import { blankHidden } from "./plotMask";
import { composeDisplayPayload, maskExcludedPayload, type PlotPayload } from "./plotdata";
import type { DataStruct, Dataset } from "./types";

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5],
  values: [[10], [16], [22], [28], [34], [40]],
  labels: ["val"],
  units: [""],
  metadata: { x_column_name: "T" },
};
// rows 0 and 5 fail the filter (val in 12..36); row 2 is excluded by hand.
const ds = (hide?: boolean): Dataset => ({
  id: "d", name: "d", data: DATA, excludedRows: [2], filter: [{ col: 0, kind: "range", min: 12, max: 36 }], ...(hide ? { filterHide: true } : {}),
});
const payload = (): PlotPayload => ({
  data: [DATA.time.slice(), DATA.values.map((r) => r[0])] as unknown as PlotPayload["data"],
  series: [{ label: "val", unit: "", axis: 0 }],
  xLabel: "T",
  xUnit: "",
} as PlotPayload);
const col = (p: PlotPayload, i: number) => Array.from(p.data[i] as ArrayLike<number | null>);

describe("hiddenOnPlot", () => {
  it("is empty unless the dataset asks, and never holds a manual exclusion", () => {
    expect([...hiddenOnPlot(ds())]).toEqual([]);
    expect([...hiddenOnPlot(ds(true))].sort()).toEqual([0, 5]);
    expect([...droppedRows(ds(true))].sort()).toEqual([0, 2, 5]); // analysis and the greyed set are unchanged by the tick
    expect(analysisView(ds(true)).rowIds).toEqual(analysisView(ds()).rowIds);
  });
  it("a tick without a filter hides nothing", () => {
    expect([...hiddenOnPlot({ ...ds(true), filter: undefined })]).toEqual([]);
  });
});

describe("maskExcludedPayload with hidden rows", () => {
  const dropped = new Set([0, 2, 5]);
  it("off (no hidden set) is exactly what it was: same x array, same companions", () => {
    const base = payload();
    const grey = maskExcludedPayload(base, dropped, "grey");
    expect(grey.data[0]).toBe(base.data[0]);
    expect(col(grey, 1)).toEqual([null, 16, null, 28, 34, null]);
    expect(col(grey, 2)).toEqual([10, null, 22, null, null, 40]);
    expect(maskExcludedPayload(base, dropped, "grey", new Set())).toEqual(grey);
  });
  it("grey mode: a hidden row is in no companion and has no x; the excluded row is still grey", () => {
    const out = maskExcludedPayload(payload(), dropped, "grey", new Set([0, 5]));
    expect(col(out, 0)).toEqual([null, 1, 2, 3, 4, null]); // ranges no axis
    expect(col(out, 1)).toEqual([null, 16, null, 28, 34, null]);
    expect(col(out, 2)).toEqual([null, null, 22, null, null, null]); // only the manual exclusion
    expect(out.series).toHaveLength(2); // the companion is still appended: the canvas' series count never depends on the tick
  });
  it("every dropped row hidden: the companion is appended and blank", () => {
    const out = maskExcludedPayload(payload(), new Set([0, 5]), "grey", new Set([0, 5]));
    expect(out.series).toHaveLength(2);
    expect(col(out, 2)).toEqual([null, null, null, null, null, null]);
  });
  it("hide mode: a hidden row loses its x as well", () => {
    const out = maskExcludedPayload(payload(), dropped, "hide", new Set([0, 5]));
    expect(out.series).toHaveLength(1);
    expect(col(out, 0)).toEqual([null, 1, 2, 3, 4, null]);
    expect(col(out, 1)).toEqual([null, 16, null, 28, 34, null]);
  });
  it("composeDisplayPayload carries the hidden set through the one compose path", () => {
    const o = { id: "d", waterfall: 0, dropped, excludedDisplay: "grey" as const, fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null };
    expect(col(composeDisplayPayload(payload(), { ...o, hidden: new Set([0, 5]) }), 2)).toEqual([null, null, 22, null, null, null]);
    expect(col(composeDisplayPayload(payload(), o), 2)).toEqual([10, null, 22, null, null, 40]);
  });
});

describe("facet panels", () => {
  it("greyFacetPanels leaves a hidden row out of the companions and ranges no axis for it", () => {
    const data: DataStruct = { ...DATA, values: DATA.values.map((r) => [...r, 0]), labels: ["val", "g"], units: ["", ""] };
    const panel = { label: facetSlices(data, 1)[0].label, payload: payload(), channels: [0], rows: [1, 3, 4] } as never;
    const [out] = greyFacetPanels([panel], data, 1, null, new Set([0, 2, 5]), new Set([0, 5]));
    expect(col(out.payload!, 0)).toEqual([null, 1, 2, 3, 4, null]);
    expect(col(out.payload!, 2)).toEqual([null, null, 22, null, null, null]);
  });
  it("blankHidden blanks a slice's own columns (the encoded grid reads them)", () => {
    const slice = { data: DATA, rows: [0, 1, 2, 3, 4, 5] as number[] };
    const out = blankHidden(slice, new Set([0, 5]));
    expect(Array.from(out.data.time).map((v) => (Number.isNaN(v) ? "x" : v))).toEqual(["x", 1, 2, 3, 4, "x"]);
    expect(out.data.values[0][0]).toBeNaN();
    expect(blankHidden(slice, new Set([9]))).toBe(slice);
  });
});

describe("the figure export", () => {
  const flat = (rows: number[]): FigureSpec => ({
    dataset: { time: rows.map((r) => DATA.time[r]), values: rows.map((r) => [DATA.values[r][0]]), labels: ["val"], units: [""], metadata: {} },
    x_key: null, y_keys: [0],
  } as unknown as FigureSpec);
  it("a flat grey export appends the manually excluded row only; hidden rows are in neither part", () => {
    const kept = [1, 3, 4];
    const off = withExcludedGhosts(flat(kept), DATA, new Set([0, 2, 5]));
    expect(off.dataset.time).toEqual([1, 3, 4, 0, 2, 5]);
    const on = withExcludedGhosts(flat(kept), DATA, new Set([0, 2, 5]), undefined, new Set([0, 5]));
    expect(on.dataset.time).toEqual([1, 3, 4, 2]);
    expect(on.y_keys).toEqual([0, 1]);
    expect(on.dataset.values[3]).toEqual([Number.NaN, 22]); // the grey companion holds row 2's value
  });
  it("every dropped row hidden: the spec is the omit build, unchanged", () => {
    const spec = flat([1, 2, 3, 4]);
    expect(withExcludedGhosts(spec, DATA, new Set([0, 5]), undefined, new Set([0, 5]))).toBe(spec);
  });
  it("a faceted or encoded figure cannot grey beside hidden rows: it omits, and says so", () => {
    const faceted = { ...flat([1, 3, 4]), facets: [{ label: "a", x: [1], series: [] }] } as unknown as FigureSpec;
    const out = withExcludedGhosts(faceted, DATA, new Set([0, 2, 5]), undefined, new Set([0, 5]));
    expect(out.facets).toBe(faceted.facets);
    expect(out.grey_excluded).toBeUndefined();
    expect(Object.getOwnPropertySymbols(out)).toHaveLength(1); // the omit-only reason rides on the spec
  });
});
