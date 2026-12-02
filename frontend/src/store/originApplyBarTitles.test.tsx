// A grouped / stacked column page opened on the Statistics stage's BAR mode takes Origin's axis titles by the rule every
// other Stat mode uses (`lib/originStatAxes.statAxisSeed`): the decoded SHOWN text, a title Origin proves hidden drawn as
// blank, else the stage's generic label. Pinned through the path a user takes (figure entry -> `applyOriginFigure` ->
// the stage's draw -> Export), on screen (the draw's labels) and in export (the categorical figure's labels).

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import StatStage from "../components/Stage/StatStage";
import { confirmExportDialog } from "../components/Stage/statExportDialogTestUtil";
import { useStatStage } from "../components/Stage/useStatStage";
import { exportCategoricalFigure } from "../lib/api/figures";
import { titledLabels } from "../components/Stage/statAxisLabels";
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

const book: DataStruct = {
  time: [1, 2, 3, 4],
  values: [[1, 3], [2, 2], [5, 15], [4, 1]],
  labels: ["B", "C"],
  units: ["", ""],
  metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C"], column_designations: { A: "X", B: "Y", C: "Y" } },
};
const ds: Dataset = { id: "d1", name: "P:Book1", data: book };

const entry = (id: string, extra: Record<string, unknown> = {}) => ({
  id, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: {
    name: id, x_from: 0, x_to: 5, x_log: false, y_from: 0, y_to: 20, y_log: false, x_title: "", y_title: "",
    n_curves: 2, annotations: [] as string[], bar_layout: "grouped" as "grouped" | "stacked" | "percent",
    curves: ["B", "C"].map((y) => ({ book: "Book1", x: "A", y, plotType: "column" as const })), ...extra,
  },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportCategoricalFigure).mockResolvedValue(undefined);
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], statMode: false, statPicks: {}, plotTitle: "",
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [
      entry("shown", { x_title: "Scenario", y_title: "Cost (M$)" }),
      entry("xOnly", { x_title: "Year" }),
      entry("hidden", { x_title_hidden: true, y_title_hidden: true }), // TEA_ExcelGraphs shape: both title objects hidden
      entry("bare"), // nothing decoded, nothing proven: the generic labels stay
      entry("mixed", { x_title: "Year", y_title_hidden: true }),
      entry("stack", { x_title: "Scenario", y_title: "Share", bar_layout: "percent" }),
    ],
  });
});


const picks = (id: string) => {
  useApp.getState().applyOriginFigure(id);
  return useApp.getState().statPicks;
};

describe("applyOriginFigure seeds a bar page's axis titles", () => {
  it("carries the shown titles and keeps the layer's value range", () => {
    expect(picks("shown")).toMatchObject({ mode: "bar", valueRange: [0, 20], dist2Extra: { xTitle: "Scenario", yTitle: "Cost (M$)" } });
    expect(picks("stack")).toMatchObject({ mode: "bar", barPercent: true, dist2Extra: { xTitle: "Scenario", yTitle: "Share" } });
  });
  it("a proven-hidden title is the blank title; an undecoded one carries nothing", () => {
    expect(picks("hidden").dist2Extra).toEqual({ xTitle: " ", yTitle: " " });
    expect(picks("mixed").dist2Extra).toEqual({ xTitle: "Year", yTitle: " " });
    expect(picks("xOnly").dist2Extra).toEqual({ xTitle: "Year" });
    expect(picks("bare").dist2Extra).toBeUndefined();
  });
});

describe("the stage's bar draw uses them", () => {
  function drawn(id: string) {
    const p = picks(id);
    const props = { active: ds, yKeys: [0, 1], xKey: null, seriesOrder: null, seed: null, onSeedConsumed: vi.fn(), picks: p }; // one stable props object: a fresh one per render re-runs the hook's effects
    const { result } = renderHook(() => useStatStage(props));
    return result;
  }
  async function labels(id: string) {
    const r = drawn(id);
    await waitFor(() => expect(r.current.draw?.mode).toBe("bar"));
    const d = r.current.draw;
    if (d?.mode !== "bar") throw new Error("bar draw expected");
    return { value: d.valueLabel, group: d.groupLabel };
  }
  it("shows the page's titles over the columns' names, even with several series", async () => {
    expect(await labels("shown")).toEqual({ value: "Cost (M$)", group: "Scenario" });
  });
  it("draws a hidden title as blank, and an undecoded one as the generic label", async () => {
    expect(await labels("hidden")).toEqual({ value: " ", group: " " });
    expect(await labels("mixed")).toEqual({ value: " ", group: "Year" });
    const bare = await labels("bare");
    expect(bare.value).toBe("value"); // two series
    expect(bare.group.trim()).not.toBe("");
    expect(bare.group).not.toBe(" ");
  });
});

describe("the export carries them", () => {
  async function exportSpec(id: string) {
    useApp.getState().applyOriginFigure(id);
    render(<StatStage />);
    fireEvent.click(await screen.findByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportCategoricalFigure).mock.calls.length).toBe(1));
    return vi.mocked(exportCategoricalFigure).mock.calls[0][0];
  }
  it("a bar page's shown titles", async () => {
    expect(await exportSpec("shown")).toMatchObject({ x_label: "Scenario", y_label: "Cost (M$)", y_domain: [0, 20] });
  });
  it("a hidden title is blank in the figure too (the TEA_ExcelGraphs shape)", async () => {
    expect(await exportSpec("hidden")).toMatchObject({ x_label: " ", y_label: " " });
  });
});

describe("every Stat mode that takes the page's titles", () => {
  const extra = { xTitle: "X text", yTitle: "Y text" };
  it("lists bar with box, violin and strip: x is the group axis, y the value axis", () => {
    for (const mode of ["box", "violin", "strip", "bar"]) {
      expect(titledLabels(mode, extra, "v", "g")).toEqual({ valueLabel: "Y text", groupLabel: "X text" });
    }
  });
  it("leaves the modes with their own seeds on the generic labels", () => {
    for (const mode of ["qq", "cdf", "pareto", "marginal", "lollipop"]) expect(titledLabels(mode, extra, "v", "g")).toEqual({ valueLabel: "v", groupLabel: "g" });
  });
});
