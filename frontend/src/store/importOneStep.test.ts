// A multi-file import is one undo step (GUI_REDESIGN_PLAN 5.4), whatever its length and whatever is done while it runs.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { importFile } from "../lib/api";
import { importCore } from "./importDatasetsLazy";
import { redoLast, undoLast, undoRoute } from "./undoRouteLazy";
import { app, picture, twoGraphs, zoom } from "../test/undoGraphs";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<Record<string, unknown>>()), importFile: vi.fn() }));

const payload = { time: [0, 1, 2], values: [[10], [20], [30]], labels: ["M"], units: ["emu"], metadata: {} };
const paths = (n: number) => Array.from({ length: n }, (_, i) => `/data/f${i}.csv`);

beforeEach(async () => {
  await importCore();
  twoGraphs();
  vi.mocked(importFile).mockReset().mockResolvedValue(payload);
});

describe("importing several files", () => {
  it("is one step: undo takes them all, redo brings them all back", async () => {
    const before = picture();
    await app().importPaths(paths(3));
    expect(app().datasets).toHaveLength(5);
    expect(app().history).toHaveLength(1);
    expect(undoRoute.label!(app())).toBe("add 3 datasets");
    undoLast();
    expect(picture()).toEqual(before);
    redoLast();
    expect(app().datasets).toHaveLength(5);
  });

  it("a batch longer than the undo depth neither splits nor pushes older steps out", async () => {
    app().setPlotTitle("older");
    const older = app().history[0].label;
    await app().importPaths(paths(60));
    expect(app().history.map((e) => e.label)).toEqual([older, "add dataset"]);
    undoLast();
    expect(app().datasets).toHaveLength(2);
    undoLast();
    expect(app().plotTitle).toBe("");
  });

  it("a file that fails, or cancelling, leaves the finished files as one step", async () => {
    vi.mocked(importFile).mockResolvedValueOnce(payload).mockRejectedValueOnce(new Error("bad")).mockResolvedValue(payload);
    await app().importPaths(paths(3));
    expect([app().datasets.length, app().history.length]).toEqual([4, 1]);
  });

  it("an edit made while it runs keeps its own step, in order", async () => {
    vi.mocked(importFile).mockResolvedValueOnce(payload).mockImplementationOnce(async () => {
      app().setCellValue("a", 0, 0, 99); // between the first file and the second
      return payload;
    });
    await app().importPaths(paths(2));
    expect(app().history).toHaveLength(3);
    undoLast();
    expect([app().datasets.length, app().datasets[0].data.values[0][0]]).toEqual([3, 99]);
    undoLast();
    expect([app().datasets.length, app().datasets[0].data.values[0][0]]).toEqual([3, 10]);
    undoLast();
    expect(app().datasets).toHaveLength(2);
  });

  it("a zoom made while it runs does not outrank the import that finished after it", async () => {
    vi.mocked(importFile).mockResolvedValueOnce(payload).mockImplementationOnce(async () => (zoom([1, 2]), payload));
    await app().importPaths(paths(2));
    undoLast();
    expect(app().datasets).toHaveLength(2);
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("undoing it leaves alone a zoom made meanwhile on a graph that stays", async () => {
    app().setPlotTitle("styled"); // so the files open in a window of their own
    zoom([1, 3]);
    vi.mocked(importFile).mockResolvedValueOnce(payload).mockImplementationOnce(async () => (app().focusWindow("B"), zoom([1, 2]), payload));
    await app().importPaths(paths(2));
    undoLast();
    expect([app().focusedWindowId, app().datasets.length, app().xLim]).toEqual(["B", 2, [1, 2]]);
    undoLast();
    expect(app().xLim).toEqual([1, 3]);
  });
});
