// Ctrl+Z pressed before store/undoRoute.ts has loaded: it waits, in order, and never lands on something done meanwhile.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { redoLast, resetUndoRouteForTests, undoLast, undoRoute, warmUndoRoute } from "./undoRouteLazy";
import { app, notices, twoGraphs, zoom } from "../test/undoGraphs";

beforeEach(() => {
  resetUndoRouteForTests();
  twoGraphs();
});

describe("a cold Undo", () => {
  it("names nothing until the module is in, then the step that is on top", async () => {
    expect(undoRoute.label).toBeUndefined();
    zoom([1, 2]);
    await warmUndoRoute();
    expect(undoRoute.label!(app())).toBe("zoom");
  });

  it("queued presses run in order", async () => {
    app().setPlotTitle("t");
    zoom([1, 2]);
    undoLast();
    undoLast();
    expect(app().xLim).toEqual([1, 2]);
    await warmUndoRoute();
    await vi.waitFor(() => expect(app().plotTitle).toBe(""));
    expect(app().xLim).toBeNull();
    redoLast();
    expect(app().plotTitle).toBe("t");
  });

  it("a press overtaken by a newer action is dropped, not turned on that action", async () => {
    zoom([1, 2]);
    undoLast();
    app().removeDatasets(["a"]);
    await warmUndoRoute();
    await Promise.resolve();
    expect(app().datasets.map((d) => d.id)).toEqual(["b"]);
    expect(app().xLim).toEqual([1, 2]);
    expect(notices()).toEqual([]);
  });
});
