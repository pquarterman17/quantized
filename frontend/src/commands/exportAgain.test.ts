// The old figure-export ids, and where each goes now: Quick export, or Export
// figure… with the format preselected (discoveryCommands.test.ts).

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ quick: vi.fn(async () => {}), view: vi.fn(async () => {}) }));
vi.mock("../lib/quickExport", () => ({ runQuickExport: mocks.quick }));
vi.mock("../lib/exportFigureView", () => ({ runExportFigureView: mocks.view, runQuickExport: mocks.quick }));

import { buildAppActions } from "../appCommands";
import { forgetFigureExports, lastFigureExport, rememberFigureExport } from "../lib/exportAgain";
import { useApp } from "../store/useApp";

const data = { time: [1, 2], values: [[10], [20]], labels: ["I"], units: ["cps"], metadata: {} };
const command = (id: string) => buildAppActions(useApp.getState).find((a) => a.id === id)!;

beforeEach(() => {
  localStorage.clear();
  mocks.quick.mockClear();
  mocks.view.mockClear();
  forgetFigureExports();
  useApp.setState({ datasets: [{ id: "a", name: "a.csv", data }, { id: "b", name: "b.csv", data }], activeId: "a", focusedWindowId: null });
});

describe("old figure-export ids", () => {
  it.each(["quick-export", "export-figure-again", "export-figure-quick"])("%s is Quick export", async (id) => {
    command(id).run();
    await vi.dynamicImportSettled();
    expect(mocks.quick).toHaveBeenCalledTimes(1);
    expect(mocks.view).not.toHaveBeenCalled();
  });

  it.each([["export-pdf", "pdf"], ["export-svg", "svg"], ["export-png", "png"]])("%s is Export figure… on %s", async (id, format) => {
    command(id).run();
    await vi.dynamicImportSettled();
    expect(mocks.view).toHaveBeenCalledWith(expect.any(Function), { format });
    expect(mocks.quick).not.toHaveBeenCalled();
  });

  it("only the two ways are listed, and the button names the format once it is known", () => {
    for (const id of ["export-figure-again", "export-figure-quick", "export-pdf", "export-svg", "export-png"]) expect(command(id).retired, id).toBe(true);
    expect(command("quick-export").labelFn!()).toBe("Quick export");
    expect(command("quick-export").shortcut).toBeUndefined();
    expect(command("export-figure").shortcut).toBe("⌘E");
    localStorage.setItem("qz.quickExport", JSON.stringify({ format: "tiff", last: "" }));
    expect(command("quick-export").labelFn!()).toBe("Quick export (TIFF)");
  });

  it("a graph's record is its own", () => {
    rememberFigureExport(useApp.getState(), { fmt: "svg", run: () => {} });
    useApp.setState({ activeId: "b" });
    expect(lastFigureExport(useApp.getState())).toBeNull();
  });
});
