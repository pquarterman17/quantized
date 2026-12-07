// A column chart over text categories (`OriginFigure.bar_categories`, ledger F-522) through the path a user takes:
// figure entry -> `applyOriginFigure` -> the Stat Stage's draw -> Export. The curves sit on two sheets whose text X
// columns differ (another order, a category one lacks); a bar must sit under its own category TEXT, with its error
// column as the whisker, on screen and in the exported figure.

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import StatStage from "../components/Stage/StatStage";
import { confirmExportDialog } from "../components/Stage/statExportDialogTestUtil";
import { useStatStage } from "../components/Stage/useStatStage";
import { exportCategoricalFigure } from "../lib/api/figures";
import type { Dataset, DataStruct } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api/figures")>()),
  exportCategoricalFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

beforeAll(async () => {
  await loadOriginApplyLibs();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
});

/** A sheet with a Text column A designated X (no numeric X) and the Y columns `cols`. */
function sheet(name: string, cells: string[], cols: Record<string, number[]>, labels: Record<string, string> = {}): DataStruct {
  const letters = Object.keys(cols);
  const rows = Math.max(cells.length, ...Object.values(cols).map((v) => v.length));
  return {
    time: Array.from({ length: rows }, (_, i) => i + 1),
    values: Array.from({ length: rows }, (_, r) => letters.map((l) => cols[l][r] ?? NaN)),
    labels: letters.map((l) => labels[l] ?? l),
    units: letters.map(() => ""),
    metadata: {
      origin_book: name, x_column_name: "", origin_column_names: letters,
      origin_text_columns: { A: cells }, column_designations: { A: "X", ...Object.fromEntries(letters.map((l) => [l, "Y"])) },
    },
  };
}

const first = sheet("Bk@2", ["x", "y", "z"], { B: [1, 2, 3], C: [0.1, 0.2, 0.3] }, { B: "Ctrl" });
const second = sheet("Bk@3", ["z", "x"], { D: [30, 10] }, { D: "Treated" }); // another order, no "y"
const dsA: Dataset = { id: "d1", name: "P:Bk@2", data: first };
const dsB: Dataset = { id: "d2", name: "P:Bk@3", data: second };

const curve = (book: string, y: string, extra: Record<string, unknown> = {}) => ({ book, x: "A", y, plotType: "column" as const, xRecorded: true, ...extra });
const entry = (id: string, curves: ReturnType<typeof curve>[], extra: Record<string, unknown> = {}) => ({
  id, stem: "P", datasetId: "d1", siblingIds: ["d1", "d2"],
  figure: {
    name: id, x_from: 0.5, x_to: 3.5, x_log: false, y_from: 0, y_to: 40, y_log: false, x_title: "Sample", y_title: "Value",
    n_curves: curves.length, annotations: [] as string[], bar_layout: "grouped" as const, bar_categories: true, curves, ...extra,
  },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportCategoricalFigure).mockResolvedValue(undefined);
  useApp.setState({
    datasets: [dsA, dsB], activeId: null, history: [], future: [], macroSteps: [], statMode: false, statPicks: {}, plotTitle: "",
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [
      entry("joined", [curve("Bk@2", "B", { yErr: "C" }), curve("Bk@3", "D")]),
      entry("broken", [curve("Bk@2", "B"), { ...curve("Bk@3", "D"), x: "Q" }]), // a text X that is not there any more
      entry("stacked", [curve("Bk@2", "B"), curve("Bk@3", "D")], { bar_layout: "percent" }),
    ],
  });
});

function drawn(id: string) {
  useApp.getState().applyOriginFigure(id);
  const s = useApp.getState();
  const active = s.datasets.find((d) => d.id === s.activeId) as Dataset;
  const props = { active, yKeys: s.yKeys, errKeys: s.errKeys, xKey: null, seriesOrder: null, seed: null, onSeedConsumed: vi.fn(), picks: s.statPicks };
  return renderHook(() => useStatStage(props)).result;
}

describe("applyOriginFigure opens a text-category chart on the joined dataset", () => {
  it("is the Stat Stage bar chart grouped by the category channel; the books are untouched", () => {
    useApp.getState().applyOriginFigure("joined");
    const s = useApp.getState();
    const active = s.datasets.find((d) => d.id === s.activeId) as Dataset;
    expect(s.statMode).toBe(true);
    expect(s.statPicks).toMatchObject({ mode: "bar", barStack: false, valueRange: [0, 40], dist2Extra: { xTitle: "Sample", yTitle: "Value" } });
    expect(s.statPicks.cols?.group?.[0]).toBe(0);
    expect(s.statShowGroupN).toBe(false); // one row per bar: "n=1" over every bar says nothing
    expect(active.data.cat_levels?.[0]).toEqual(["x", "y", "z"]);
    expect(active.data.labels).toEqual(["category", "Ctrl", "Ctrl (error)", "Treated"]);
    expect(active.errorRoles).toEqual([{ channel: 2, target: 1, axis: "y", side: "both" }]);
    expect(s.datasets.find((d) => d.id === "d1")?.data).toBe(first);
    expect(s.datasets.find((d) => d.id === "d2")?.data).toBe(second);
  });

  it("draws each bar under its own category text, the error column as its whisker", async () => {
    const r = drawn("joined");
    await waitFor(() => expect(r.current.draw?.mode).toBe("bar"));
    const d = r.current.draw;
    if (d?.mode !== "bar") throw new Error("bar draw expected");
    expect(d.data.groups.map((g) => g.label)).toEqual(["x", "y", "z"]);
    expect(d.data.seriesLabels).toEqual(["Ctrl", "Treated"]);
    const mean = d.data.groups.map((g) => g.series.map((c) => c.mean));
    expect(mean[0]).toEqual([1, 10]);
    expect(mean[1][0]).toBe(2);
    expect(Number.isNaN(mean[1][1])).toBe(true); // "y" has no bar for Treated: Bk@3 lacks that category
    expect(mean[2]).toEqual([3, 30]); // z: row 3 of one sheet, row 1 of the other
    expect(d.data.groups.map((g) => g.series[0].err)).toEqual([0.1, 0.2, 0.3]);
    expect(d.data.groups[0].series[1].err).toBeUndefined();
    expect(d.groupLabel).toBe("Sample");
  });

  it("a 100 % layout shares each category's bars", async () => {
    const r = drawn("stacked");
    await waitFor(() => expect(r.current.draw?.mode).toBe("bar"));
    const d = r.current.draw;
    if (d?.mode !== "bar") throw new Error("bar draw expected");
    const share = d.data.groups[0].series.map((c) => c.mean);
    expect(share[0]).toBeCloseTo((1 / 11) * 100, 9);
    expect(share[1]).toBeCloseTo((10 / 11) * 100, 9);
  });

  it("draws a series that has a value in the last category only (Etna Graph17's FeO)", async () => {
    const oxides = sheet("Bk@4", ["x", "y", "z"], { B: [1, 2, 3], C: [NaN, NaN, 10], D: [4, 5, NaN] }, { B: "SiO2", C: "FeO", D: "Fe2O3" });
    useApp.setState({
      datasets: [{ id: "d1", name: "P:Bk@4", data: oxides }],
      originFigures: [{ ...entry("late", [curve("Bk@4", "B"), curve("Bk@4", "C"), curve("Bk@4", "D")], { bar_layout: "stacked" }), siblingIds: ["d1"] }],
    });
    const r = drawn("late");
    await waitFor(() => expect(r.current.draw?.mode).toBe("bar"));
    const d = r.current.draw;
    if (d?.mode !== "bar") throw new Error("bar draw expected");
    expect(useApp.getState().yKeys).toEqual([1, 2, 3]); // by name: the app's own choice skips a column that starts blank
    expect(d.data.seriesLabels).toEqual(["SiO2", "FeO", "Fe2O3"]);
    expect(d.data.groups[2].series[1].mean).toBe(10);
  });

  it("fails closed when a text X is gone: empty, never the lines of its columns", () => {
    useApp.getState().applyOriginFigure("broken");
    const s = useApp.getState();
    expect(s.statMode).toBeFalsy();
    expect(s.yKeys).toEqual([]);
  });
});

describe("a column chart over a numeric X whose sheet states no column roles (tilapia gucao)", () => {
  it("draws the error column its curve records as the whisker, not as a bar", async () => {
    const plain = sheet("Bk@5", [], { B: [60, 102, 105], C: [5, 10, 14], D: [51, 113, 122], E: [6, 18, 20] });
    const data = { ...plain, time: [0, 28, 56], metadata: { origin_book: "Bk@5", x_column_name: "A", origin_column_names: ["B", "C", "D", "E"] } };
    const curves = [curve("Bk@5", "B", { yErr: "C" }), curve("Bk@5", "D", { yErr: "E" })];
    useApp.setState({
      datasets: [{ id: "d1", name: "P:Bk@5", data }],
      originFigures: [{ ...entry("numeric", curves, { bar_categories: undefined, y_to: 200 }), siblingIds: ["d1"] }],
    });
    const r = drawn("numeric");
    await waitFor(() => expect(r.current.draw?.mode).toBe("bar"));
    const d = r.current.draw;
    if (d?.mode !== "bar") throw new Error("bar draw expected");
    expect(d.data.seriesLabels).toEqual(["B", "D"]);
    expect(d.data.groups.map((g) => g.series.map((c) => c.err))).toEqual([[5, 6], [10, 18], [14, 20]]);
    expect(useApp.getState().datasets[0].errorRoles).toBeUndefined(); // the sheet keeps its own roles
    expect(r.current.errorNote).toMatch(/error column/); // "from column", as on a sheet with roles
  });
});

describe("the export carries the joined chart", () => {
  it("posts the categories by text and the values under them", async () => {
    useApp.getState().applyOriginFigure("joined");
    render(<StatStage />);
    fireEvent.click(await screen.findByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportCategoricalFigure).mock.calls.length).toBe(1));
    const spec = vi.mocked(exportCategoricalFigure).mock.calls[0][0];
    expect(spec).toMatchObject({ x_label: "Sample", y_label: "Value", y_domain: [0, 40] });
    expect(spec.groups).toEqual(["x", "y", "z"]);
    expect(spec.series).toEqual(["Ctrl", "Treated"]);
    expect(spec.values[0]).toEqual([1, 10]);
    expect(spec.values[1][0]).toBe(2);
    expect(spec.values[1][1] === null || Number.isNaN(spec.values[1][1])).toBe(true); // no bar: the category is missing
    expect(spec.values[2]).toEqual([3, 30]);
    expect(spec.errors.map((row) => row[0])).toEqual([0.1, 0.2, 0.3]); // the error column rides as the whisker
  });
});
