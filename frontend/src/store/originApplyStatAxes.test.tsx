// A Stat page's decoded axis titles and value range through the path a user takes (a figure entry ->
// `applyOriginFigure` -> the Statistics stage -> Export): the page's SHOWN titles replace the stage's generic
// labels, a title Origin hides stays hidden, an empty title keeps the generic label, and a box / violin page's
// decoded linear Y range is the stage's fixed window, in the export's y_domain too.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import StatStage from "../components/Stage/StatStage";
import { confirmExportDialog } from "../components/Stage/statExportDialogTestUtil";
import { exportStatplotFigure } from "../lib/api/figures";
import { statsRidgeline } from "../lib/api/statsDist2";
import type { Dataset, DataStruct, OriginCurve } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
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
  values: [[0.1, 1, 3], [0.4, 2, 2], [2.5, 1, 1.5], [3.2, 2.5, 0.5]],
  labels: ["B", "C", "D"],
  units: ["", "", ""],
  metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C", "D"], column_designations: { A: "X", B: "Y", C: "Y", D: "Y" } },
};
const ds: Dataset = { id: "d1", name: "P:Book1", data: book };

const curves = (plotType: OriginCurve["plotType"]): OriginCurve[] => ["B", "C", "D"].map((y) => ({ book: "Book1", x: "", y, plotType }));
const entry = (id: string, plotType: OriginCurve["plotType"], extra: Record<string, unknown> = {}) => ({
  id, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: {
    name: id, x_from: 0, x_to: 4, x_log: false, y_from: -0.5, y_to: 3.5, y_log: false, x_title: "", y_title: "Range",
    n_curves: 3, annotations: [] as string[], curves: curves(plotType), ...extra,
  },
});

beforeEach(() => {
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], statMode: false, statPicks: {}, plotTitle: "",
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [
      entry("box", "box"),
      entry("violin", "violin"),
      entry("strip", "strip", { x_title: "Depth" }),
      entry("half", "half_violin"),
      entry("paired", "paired"),
      entry("hist", "histogram", { x_title: "Value" }),
      entry("ridgeHidden", "ridgeline", { y_title: "", ridge: { x_hidden: true, overlap: 2 } }),
      entry("ridgeShown", "ridgeline", { y_title: "", ridge: { title: "Density axis" } }),
      entry("ridgePlain", "ridgeline", { y_title: "" }),
      entry("ridgeLog", "ridgeline", { y_title: "", y_log: true }),
      entry("ridgeReversed", "ridgeline", { y_title: "", y_from: 3.5, y_to: -0.5 }),
      entry("ridgeX", "ridgeline", { y_title: "", x_from: 2, x_to: 8 }), // the stacking pair moves; the value window does not
      entry("boxLog", "box", { y_log: true }),
      entry("boxFlat", "box", { y_from: 2, y_to: 2 }),
      entry("boxBare", "box", { y_title: "" }),
      entry("boxHidden", "box", { y_title: "", x_title_hidden: true, y_title_hidden: true }), // soil deep Graph1: no x title
      entry("ridgeXHidden", "ridgeline", { y_title: "", x_title_hidden: true }),
    ],
  });
});
afterEach(() => vi.mocked(exportStatplotFigure).mockClear());

const picks = (id: string) => {
  useApp.getState().applyOriginFigure(id);
  return useApp.getState().statPicks;
};

describe("applyOriginFigure seeds a Stat page's axis titles and range", () => {
  it("a box and a violin page carry the shown y title and the decoded y range", () => {
    for (const id of ["box", "violin"]) {
      expect(picks(id)).toMatchObject({ mode: id, valueRange: [-0.5, 3.5], dist2Extra: { yTitle: "Range" } });
    }
  });
  it("an empty x title proves nothing: no xTitle, the generic label stays", () => {
    expect(picks("box").dist2Extra?.xTitle).toBeUndefined();
    expect(picks("boxBare").dist2Extra).toBeUndefined();
  });
  it("a shown x title is carried", () => {
    expect(picks("strip").dist2Extra).toMatchObject({ xTitle: "Depth", yTitle: "Range" });
    expect(picks("hist").dist2Extra?.xTitle).toBe("Value");
  });
  it("the kinds with no axis-limit option keep their own range", () => {
    for (const id of ["strip", "half", "paired", "hist", "ridgePlain"]) expect(picks(id).valueRange).toBeUndefined();
  });
  it("a log or empty range is not carried", () => {
    expect(picks("boxLog").valueRange).toBeUndefined();
    expect(picks("boxFlat").valueRange).toBeUndefined();
  });
  it("a ridgeline whose x title Origin hides carries an empty xTitle; a shown one keeps its ridgeTitle", () => {
    expect(picks("ridgeHidden").dist2Extra).toEqual({ xTitle: "", ridgeMin: -0.5, ridgeMax: 3.5 });
    expect(picks("ridgeHidden").ridgeOverlap).toBe(2);
    expect(picks("ridgeShown").dist2Extra).toMatchObject({ ridgeTitle: "Density axis" });
    expect(picks("ridgePlain").dist2Extra).toEqual({ ridgeMin: -0.5, ridgeMax: 3.5 });
  });
  it("a ridgeline's value window is the layer's Y pair, never the X pair (F-325)", () => {
    expect(picks("ridgeX").dist2Extra).toEqual({ ridgeMin: -0.5, ridgeMax: 3.5 });
    expect(picks("ridgeX").valueRange).toBeUndefined();
  });
  it("a log or reversed ridgeline range carries no window", () => {
    expect(picks("ridgeLog").dist2Extra).toBeUndefined();
    expect(picks("ridgeReversed").dist2Extra).toBeUndefined();
  });
});

describe("a Stat page title Origin hides (F-330)", () => {
  it("is the blank title, so the stage draws none; an unproven empty title still keeps the generic label", () => {
    expect(picks("boxHidden").dist2Extra).toMatchObject({ xTitle: " ", yTitle: " " });
    expect(picks("boxBare").dist2Extra).toBeUndefined();
  });
  it("on a ridgeline is the empty xTitle its painter reads", () => {
    expect(picks("ridgeXHidden").dist2Extra).toEqual({ xTitle: "", ridgeMin: -0.5, ridgeMax: 3.5 }); // + the page's value window (F-325)
  });
});

describe("the Statistics stage and its export carry the page's titles and range", () => {
  async function exportSpec(id: string) {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); })); // box / violin fall back to the local stats
    useApp.getState().applyOriginFigure(id);
    render(<StatStage />);
    fireEvent.click(await screen.findByRole("button", { name: /Export/ }));
    await confirmExportDialog(); // the button opens File > Export (#1402)
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    return vi.mocked(exportStatplotFigure).mock.calls[0][0];
  }
  it("box: y title 'Range', the generic 'channel' x title stays, y_domain is the decoded range", async () => {
    const spec = await exportSpec("box");
    expect(spec).toMatchObject({ kind: "box", y_label: "Range", x_label: "channel", y_domain: [-0.5, 3.5] });
  });
  it("box with both titles hidden: the export draws neither title (the generic 'channel' is gone)", async () => {
    const spec = await exportSpec("boxHidden");
    expect(spec).toMatchObject({ kind: "box", y_label: " ", x_label: " " });
  });
  it("box with a shown x title", async () => {
    const spec = await exportSpec("strip");
    expect(spec).toMatchObject({ kind: "strip", y_label: "Range", x_label: "Depth" });
    expect(spec.y_domain).toEqual([-0.5, 3.5]); // the page's own Y range reaches a strip through the view's yLim, as it reaches a box (statistics plots obey the page's axis settings)
  });
});

describe("a ridgeline page opens on Origin's value window, and the user can take it back", () => {
  const WIRE = {
    bw: "scott", domain: [-0.3, 3.8], d_max: 1,
    groups: ["B", "C", "D"].map(() => ({ n: 4, x: [-0.3, 0.5, 1.5, 3.8], density: [0.1, 0.8, 0.4, 0.1], bandwidth: 0.5 })),
  };
  async function exportRidge(blankMin: boolean) {
    vi.mocked(statsRidgeline).mockResolvedValue(WIRE as never);
    useApp.getState().applyOriginFigure("ridgePlain");
    render(<StatStage />);
    const min = await screen.findByLabelText("ridgeline minimum");
    expect((min as HTMLInputElement).value).toBe("-0.5"); // the page's window is what the user sees
    expect((screen.getByLabelText("ridgeline maximum") as HTMLInputElement).value).toBe("3.5");
    if (blankMin) {
      fireEvent.focus(min);
      fireEvent.change(min, { target: { value: "" } });
      fireEvent.keyDown(min, { key: "Enter" });
      await waitFor(() => expect(useApp.getState().statPicks.dist2Extra).toEqual({ ridgeMax: 3.5 }));
    }
    fireEvent.click(await screen.findByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    return vi.mocked(exportStatplotFigure).mock.calls[0][0] as { ridgeline: Record<string, unknown> };
  }
  it("the export carries the page's window", async () => {
    const spec = await exportRidge(false);
    expect(spec.ridgeline).toMatchObject({ x_min: -0.5, x_max: 3.5 });
  });
  it("blanking the minimum returns that end to the data's own range", async () => {
    const spec = await exportRidge(true);
    expect(spec.ridgeline).not.toHaveProperty("x_min");
    expect(spec.ridgeline).toMatchObject({ x_max: 3.5 });
  });
});
