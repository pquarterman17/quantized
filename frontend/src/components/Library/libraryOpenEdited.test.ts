// Pass 33 L1 (owner decision): two Origin graphs over ONE worksheet. Opening the second from the Library replaces the
// focused window in place while the first page is as applied, but once the user has edited it since the apply the second
// opens in a NEW window and the first keeps its edit. Every case goes through the real `openOriginFigure`, the real
// `applyOriginFigure` and the real undo.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetPagesShown } from "../../lib/originSamePage";
import type { Dataset, DataStruct, OriginFigure } from "../../lib/types";
import { loadOriginApplyLibs } from "../../store/originApplyLibs";
import { useApp } from "../../store/useApp";
import { mainWindow } from "../../store/windowDefaults";
import { openOriginFigure } from "./libraryOpen";

vi.mock("../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../../lib/pageOpenSign", () => ({ openPageWithSign: (run: () => unknown) => Promise.resolve(run()) }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const book: DataStruct = {
  time: [1, 2, 3], values: [[1], [2], [3]], labels: ["B"], units: [""],
  metadata: { origin_book: "Book1", x_column_name: "", origin_column_names: ["B"], column_designations: { A: "X", B: "Y" } },
};
const figure = (name: string): OriginFigure =>
  ({ name, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 4, y_log: false, n_curves: 0, annotations: [],
     curves: [{ book: "Book1", x: "", y: "B" }] }) as OriginFigure;
const entry = (id: string, name: string) => ({ id, stem: "P", datasetId: "d1", siblingIds: ["d1"], figure: figure(name) });
const ds = (): Dataset => ({ id: "d1", name: "Book1", data: book });
const app = () => useApp.getState();
const open = async (id: string) => { openOriginFigure(id); await Promise.resolve(); };

beforeEach(() => {
  forgetPagesShown();
  useApp.setState({
    datasets: [ds()], activeId: "d1", history: [], future: [], macroSteps: [],
    annotations: [], regionShades: [], shapes: [], refLines: [], plotTitle: "",
    plotWindows: [mainWindow("d1", "w1")], focusedWindowId: "w1",
    originFigures: [entry("fa", "GA"), entry("fb", "GB")] as never,
  });
});

describe("Library open of a second graph over the same worksheet", () => {
  it("replaces an untouched page in place", async () => {
    await open("fa");
    expect(app().plotWindows).toHaveLength(1);
    await open("fb");
    expect(app().plotWindows).toHaveLength(1);
    expect(app().focusedWindowId).toBe("w1");
  });

  it("opens a NEW window once the page was edited, and the first page keeps the edit", async () => {
    await open("fa");
    app().setPlotTitle("my title");
    app().setYAxisLabel("my y");
    await open("fb");
    expect(app().plotWindows).toHaveLength(2);
    const first = app().plotWindows.find((w) => w.id === "w1")!;
    expect(app().focusedWindowId).not.toBe("w1");
    expect(JSON.stringify(first)).toContain("my title");
  });

  it("an edit that was undone counts as untouched again", async () => {
    await open("fa");
    app().setPlotTitle("my title");
    app().undo();
    await open("fb");
    expect(app().plotWindows).toHaveLength(1);
  });

  it("the page replaced in place is the new baseline: edit it, and the next open leaves it alone", async () => {
    await open("fa");
    await open("fb");
    expect(app().plotWindows).toHaveLength(1);
    app().setPlotTitle("edited B");
    await open("fa");
    expect(app().plotWindows).toHaveLength(2);
  });
});
