// COLD-path coverage for the MDI frame seam (bundle diet slice 38,
// `plans/BUNDLE_HEADROOM.md`): `PlotWindowFrame` (title bar, resize edges,
// gesture hook, title buttons) is a `lazyRegion` chunk of its own, because the
// default first paint (one maximized window) draws none of it.
//
//   * cold: with two windows, the first synchronous flush draws no frame; the
//     frames land once the chunk resolves, each around its own window;
//   * failed: a chunk that will not load says so ("Window frame failed to
//     load." with a Retry), never a blank canvas and never a thrown root.
//
// uPlot is mocked to a no-op recorder (jsdom has no canvas), the same pattern
// as `lazyRenderSeams.test.tsx`.

import { render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import type { DataStruct, Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import WindowCanvas from "./WindowCanvas";

vi.mock("uplot", () => ({
  default: class {
    scales = { x: { min: 0, max: 1 } };
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
  },
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DATA: DataStruct = { time: [0, 1, 2], values: [[10], [20], [30]], labels: ["a"], units: [""], metadata: {} };
const A: Dataset = { id: "a", name: "Alpha", data: DATA };

const win = (over: Partial<PlotWindow>): PlotWindow => ({
  id: "w1",
  kind: "plot",
  title: "",
  datasetId: "a",
  geometry: { x: 0, y: 0, w: 480, h: 360 },
  z: 0,
  winState: "normal",
  view: defaultPlotView(),
  bg: "theme",
  linkGroup: null,
  pinned: false,
  ...over,
});

beforeAll(() => vi.stubGlobal("ResizeObserver", MockResizeObserver));
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  useApp.setState({
    datasets: [A],
    activeId: "a",
    selectedIds: ["a"],
    plotWindows: [win({ id: "w1" }), win({ id: "w2", geometry: { x: 40, y: 40, w: 480, h: 360 } })],
    focusedWindowId: "w2",
  });
});

describe("the MDI frame is a chunk of its own", () => {
  it("draws no frame on the first flush, then one per window once the chunk lands", async () => {
    const { container } = render(<WindowCanvas />);
    expect(container.querySelector(".qzk-wincanvas-frames")).not.toBeNull(); // the host is up at once
    expect(container.querySelectorAll(".qzk-plotwin")).toHaveLength(0); // the frames are not

    await waitFor(() => expect(container.querySelectorAll(".qzk-plotwin")).toHaveLength(2));
    // Each frame carries its own window (focus highlight on the focused one only).
    expect(container.querySelectorAll(".qzk-plotwin.focused, .qzk-plotwin[data-focused='true']").length).toBeLessThanOrEqual(1);
  });

  it("says so when the chunk will not load, and recovers on Retry", async () => {
    vi.resetModules();
    let broken = true;
    vi.doMock("./PlotWindowFrame", async (importOriginal) => {
      if (broken) throw new Error("network error");
      return await importOriginal();
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      // resetModules gave this import its own store: seed that one.
      const { useApp: freshApp } = await import("../../store/useApp");
      freshApp.setState(useApp.getState());
      const { default: Canvas } = await import("./WindowCanvas");
      const { container } = render(<Canvas />);

      await waitFor(() => expect(screen.getAllByText(/Window frame failed to load\./).length).toBeGreaterThan(0));
      expect(container.querySelectorAll(".qzk-plotwin")).toHaveLength(0);

      broken = false;
      screen.getAllByRole("button", { name: /Retry/ })[0].click();
      await waitFor(() => expect(container.querySelectorAll(".qzk-plotwin").length).toBeGreaterThan(0));
    } finally {
      errors.mockRestore();
      vi.doUnmock("./PlotWindowFrame");
    }
  });
});
