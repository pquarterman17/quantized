// A date or time column picked as X draws the date or clock axis; a date on Y2 and Y3+ is checked the same way; the first plot
// never draws a date column as a curve; the figure spec carries the X column's kind. All through the real readers and the
// real store action, not a helper alone.

import { beforeEach, describe, expect, it } from "vitest";

import { buildFigureSpec } from "./figureSpec";
import { xTimeSpec } from "./figureXTime";
import { defaultPlotView } from "./plotview";
import { renameTimeColumn } from "./columnTimeCarry";
import { firstPlot } from "./firstPlot";
import { buildColumns } from "./plotdata";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

const T0 = Date.UTC(2026, 2, 24, 12, 0, 0) / 1000;
const data = (meta: Record<string, unknown> = {}): Dataset["data"] => ({
  time: [0, 1, 2],
  values: [[T0, 20, 5], [T0 + 3600, 21, 6], [T0 + 7200, 22, 7]],
  labels: ["Stamp", "Temp", "Level"],
  units: ["", "C", "mm"],
  metadata: meta,
});
const ds = (over: Partial<Dataset> = {}, meta: Record<string, unknown> = {}): Dataset => ({ id: "d", name: "d", data: data(meta), ...over });
const FORMAT = { kind: "date", digits: 0, pattern: "DD.MM.YYYY" } as const;

describe("a date column picked as X", () => {
  it("draws the date axis when the importer flagged it, and 'date' when every value is midnight", () => {
    expect(buildColumns(data({ time_columns: { Stamp: "datetime" } }), null, 0, [1]).xIsDate).toBe(true);
    const midnight = { ...data({ time_columns: { Stamp: "datetime" } }), values: [[86400, 1, 1], [172800, 2, 2], [259200, 3, 3]] };
    expect(buildColumns(midnight, null, 0, [1]).xIsDate).toBe("date");
  });

  it("draws a clock for a time-of-day column, and nothing special for a number column", () => {
    expect(buildColumns(data({ time_columns: { Stamp: "clock" } }), null, 0, [1]).xIsDate).toBe("clock");
    expect(buildColumns(data(), null, 0, [1]).xIsDate).toBeUndefined();
  });

  it("reads the user's Format choice when the caller passes the column properties (a later pick, a second data set)", async () => {
    const { xTimeFlags } = await import("./plotXTime");
    const props = { 0: { format: FORMAT } };
    expect(xTimeFlags(data(), 0, props)).toEqual({ xIsDate: true, xTimePattern: "DD.MM.YYYY" });
    expect(xTimeFlags(data(), 1, props)).toEqual({}); // another column is still a number
    expect(xTimeFlags(data(), 0)).toEqual({}); // no format, no flag: as before
    const other = { ...data(), labels: ["Other", "Temp", "Level"] };
    expect(xTimeFlags(other, 0, { 0: { format: { kind: "time", digits: 0, pattern: "HH:MM" } } })).toEqual({ xIsDate: "clock", xTimePattern: "HH:MM" });
  });

  it("the figure spec carries the X column's kind and pattern, and nothing for a number column", () => {
    expect(xTimeSpec(ds({ columnProps: { 0: { format: FORMAT } } }), 0)).toEqual({ x_time: { kind: "date", pattern: "DD.MM.YYYY" } });
    expect(xTimeSpec(ds({}, { time_columns: { Stamp: "datetime" } }), 0)).toEqual({}); // flagged: the server reads the same flag, the request is as it was
    expect(xTimeSpec(ds(), 1)).toEqual({});
    expect(xTimeSpec(undefined, 0)).toEqual({}); // a frozen export: the server reads the importers' flags
  });
});

describe("a date on Y", () => {
  beforeEach(() => {
    useApp.setState({ datasets: [ds({ columnProps: { 0: { format: FORMAT } } })], activeId: "d", yKeys: null, history: [], future: [], status: "" });
  });

  it("a date column alone is a Y curve; one that does not share the first column's kind is refused with the reason", () => {
    useApp.getState().setYKeys([0]);
    expect(useApp.getState().yKeys).toEqual([0]);
    useApp.getState().setYKeys([0, 1]);
    expect(useApp.getState().yKeys).toEqual([0]); // the first pick decides the kind of the axis
    expect(useApp.getState().status).toMatch(/not plotted on Y: a date, a time of day and numbers do not share a Y axis/);
    useApp.getState().setYKeys([1, 0, 2]);
    expect(useApp.getState().yKeys).toEqual([1, 2]);
  });

  it("a null (all columns) and plain numbers are untouched", () => {
    useApp.getState().setYKeys([1, 2]);
    expect(useApp.getState().yKeys).toEqual([1, 2]);
    useApp.getState().setYKeys(null);
    expect(useApp.getState().yKeys).toBeNull();
  });
});

describe("a date on Y2 and Y3+", () => {
  beforeEach(() => {
    useApp.setState({ datasets: [ds({ columnProps: { 0: { format: FORMAT } } })], activeId: "d", yKeys: [1], y2Keys: null, yAxes: [], yAxisOf: {}, history: [], future: [], status: "" });
  });

  it("Y2 draws one kind, as Y does: a date beside numbers is refused with the reason, a date alone is taken", () => {
    useApp.getState().setY2Keys([2, 0]);
    expect(useApp.getState().y2Keys).toEqual([2]); // the first pick decides the kind of the axis
    expect(useApp.getState().status).toMatch(/not plotted on Y2: a date, a time of day and numbers do not share a Y axis/);
    useApp.getState().setY2Keys([0]);
    expect(useApp.getState().y2Keys).toEqual([0]);
    useApp.setState({ y2Keys: [0, 2] }); // a saved window that holds a mix: an unrelated edit keeps it
    useApp.getState().setY2Keys([0, 2]);
    expect(useApp.getState().y2Keys).toEqual([0, 2]);
  });

  it("Y3 and up take a date column when the axis holds dates only, and say why not when it holds numbers", async () => {
    const { setSeriesYAxis } = await import("./multiYEdit");
    setSeriesYAxis(useApp.getState as never, 0, 3);
    expect(useApp.getState().yAxisOf).toEqual({ 0: 3 });
    setSeriesYAxis(useApp.getState as never, 2, 3);
    expect(useApp.getState().yAxisOf).toEqual({ 0: 3 });
    expect(useApp.getState().status).toMatch(/not plotted on Y3: a date, a time of day and numbers do not share a Y axis/);
    setSeriesYAxis(useApp.getState as never, 2, 4);
    expect(useApp.getState().yAxisOf).toEqual({ 0: 3, 2: 4 });
  });
});

describe("the first plot", () => {
  it("never draws a date or clock column as a curve by itself, and keeps the rest", () => {
    const fp = firstPlot(data({ time_columns: { Stamp: "datetime" } }), null);
    expect(fp.yKeys).not.toContain(0); // Stamp is left off (Temp is a monitor against this X, so only Level remains)
    expect(fp.yKeys).toContain(2);
    const noDates = firstPlot(data(), null);
    expect(noDates.yKeys === null || noDates.yKeys.includes(0)).toBe(true); // without the flag nothing is left off here
  });
});

describe("through the real figure spec", () => {
  const opts = { fmt: "svg", style: "default", dpi: 300, title: "", xLabel: "", yLabel: "" };
  it("a date column picked as X puts its kind on the request, and a number X puts nothing", () => {
    const get = (() => ({ ...defaultPlotView(), xKey: 0, yKeys: [1] })) as never;
    const spec = buildFigureSpec(get, ds({ columnProps: { 0: { format: FORMAT } } }), "log", opts);
    expect(spec.x_key).toBe(0);
    expect(spec.x_time).toEqual({ kind: "date", pattern: "DD.MM.YYYY" });
    const plain = buildFigureSpec((() => ({ ...defaultPlotView(), xKey: 1, yKeys: [2] })) as never, ds({ columnProps: { 0: { format: FORMAT } } }), "log", opts);
    expect("x_time" in plain).toBe(false);
  });
});

describe("renaming a date column", () => {
  it("moves its flag to the new label and leaves everything else alone", () => {
    const meta = { time_columns: { Stamp: "datetime" }, other: 1 };
    expect(renameTimeColumn(meta, "Stamp", "When")).toEqual({ time_columns: { When: "datetime" }, other: 1 });
    expect(renameTimeColumn(meta, "Temp", "T")).toBe(meta);
    expect(renameTimeColumn(undefined, "a", "b")).toBeUndefined();
  });
});
