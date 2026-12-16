// A Pie window that an Origin pie page opened goes with the next page shown, whatever path that page takes. A multi-layer page
// returns from the apply before the single-figure pie check runs, so the window of soil deep Graph3 stayed over Graph4 and drew
// that page's 132 rows as 132 wedges (pass 33, lane U2). Negative control: a window the user opened by hand stays.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useAuxFigureStore } from "../components/workshops/ternary/auxFigureStore";
import type { Dataset, DataStruct } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { releasePagePie } from "../lib/piePending";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const book: DataStruct = {
  time: [1, 2, 3],
  values: [[69, 1], [45, 2], [18, 3]],
  labels: ["B", "C"],
  units: ["", ""],
  metadata: { origin_book: "soildeep", origin_column_names: ["B", "C"], x_column_name: "A" },
};
const ds: Dataset = { id: "d1", name: "soildeep", data: book };
const base = {
  x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 100, y_log: false,
  n_curves: 1, annotations: [] as string[],
};
const entry = (id: string, name: string, figure: Record<string, unknown>) => ({
  id, stem: "soil", datasetId: "d1", siblingIds: ["d1"], figure: { ...base, name, ...figure },
});

beforeEach(() => {
  releasePagePie(); // no page owns a window left over from the test before
  useAuxFigureStore.setState({ pieOpen: false });
  useApp.setState({
    datasets: [ds], activeId: "d1", history: [], future: [], macroSteps: [],
    xKey: null, yKeys: [0], hiddenChannels: [],
    originFigures: [
      entry("pie", "Graph3", { pie: { book: "soildeep", x: "A", y: ["B"], hole: 0 }, curves: [{ book: "soildeep", x: "A", y: "B" }] }),
      entry("two-a", "Graph4", { layer: 1, curves: [{ book: "soildeep", x: "A", y: "B" }] }),
      entry("two-b", "Graph4", { layer: 2, curves: [{ book: "soildeep", x: "A", y: "C" }] }),
      entry("one", "Graph1", { curves: [{ book: "soildeep", x: "A", y: "B" }] }),
    ],
  });
});

describe("a pie page's Pie window", () => {
  it.each(["two-a", "two-b", "one"])("closes when %s is applied next", (next) => {
    useApp.getState().applyOriginFigure("pie");
    expect(useAuxFigureStore.getState().pieOpen).toBe(true);
    useApp.getState().applyOriginFigure(next);
    expect(useAuxFigureStore.getState().pieOpen).toBe(false);
  });

  it("stays when the same pie page is applied again", () => {
    useApp.getState().applyOriginFigure("pie");
    useApp.getState().applyOriginFigure("pie");
    expect(useAuxFigureStore.getState().pieOpen).toBe(true);
  });

  it("negative control: a window opened by hand is left alone by a multi-layer page", () => {
    useAuxFigureStore.setState({ pieOpen: true });
    useApp.getState().applyOriginFigure("two-a");
    expect(useAuxFigureStore.getState().pieOpen).toBe(true);
  });
});
