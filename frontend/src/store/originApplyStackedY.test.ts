// falcon `fig_data` (browser-look37 W3): two layers of ONE book on STACKED decoded frames are two panels, never a
// right axis. Origin draws a y2 layer at its host's own frame, so only coincident frames pair as y2. Every layer's
// decoded, shown x title travels with its panel (layer 1's blank title stays blank, layer 2's "Time (hour)" shows).
// Negative control: the same two layers on one frame stay a double-Y; an undecoded frame keeps the idiom.

import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { SpatialComposition } from "../lib/composition";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const xs = [0, 1, 2, 3];
const book: DataStruct = {
  time: xs,
  values: xs.map((x) => [10 + x, 2 + x]),
  labels: ["Load", "Renewable"],
  units: ["MW", "MW"],
  metadata: { origin_book: "B1", x_column_name: "A", origin_column_names: ["B", "C"] },
};
const datasets: Dataset[] = [{ id: "d1", name: "P:B1", data: book }];

type Frame = OriginFigure["frame"];
const layer = (id: string, n: number, y: string, frame: Frame, xTitle: string, yTitle: string) => ({
  id, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: {
    name: "fig_data", layer: n, frame, x_from: 0, x_to: 3, x_log: false, y_from: 0, y_to: 20, y_log: false,
    n_curves: 1, annotations: [] as string[], x_title: xTitle, y_title: yTitle,
    curves: [{ book: "B1", x: "A", y }],
  } as OriginFigure,
});
const topFrame = { left: 548, top: 96, right: 6572, bottom: 2081 };
const lowFrame = { left: 548, top: 2320, right: 6572, bottom: 4305 };

const panelsOf = (): SpatialComposition["panels"] => {
  const c = useApp.getState().composition;
  return c && "panels" in c ? (c as SpatialComposition).panels : [];
};

beforeEach(() => {
  useApp.setState({
    datasets, activeId: null, history: [], future: [], macroSteps: [],
    xKey: null, yKeys: null, y2Keys: null, hiddenChannels: [], composition: null, stackMode: false,
  });
});

describe("two same-book layers on stacked frames", () => {
  beforeEach(() => {
    useApp.setState({
      originFigures: [
        layer("L1", 1, "B", topFrame, "", "Load(MW)"),
        layer("L2", 2, "C", lowFrame, "Time (hour)", "Renewable Energy Forecasts(MW)"),
      ],
    });
  });

  it("opens as two stacked panels with no right axis, whichever layer is clicked", () => {
    for (const id of ["L1", "L2"]) {
      useApp.setState({ composition: null, y2Keys: null });
      useApp.getState().applyOriginFigure(id);
      const panels = panelsOf();
      expect(panels).toHaveLength(2);
      expect(panels.map((p) => p.row)).toEqual([0, 1]);
      expect(useApp.getState().y2Keys ?? []).toEqual([]);
    }
  });

  it("keeps each layer's own decoded x title: blank (null = forced blank, never synthesized) on layer 1, shown on layer 2", () => {
    useApp.getState().applyOriginFigure("L1");
    const panels = panelsOf();
    expect(panels.map((p) => p.xAxisLabel)).toEqual([null, "Time (hour)"]);
    expect(panels.map((p) => p.yAxisLabel)).toEqual(["Load(MW)", "Renewable Energy Forecasts(MW)"]);
    // Neither title is the data-derived "t" fallback.
    expect(JSON.stringify(panels.map((p) => p.xAxisLabel))).not.toContain("\"t\"");
  });
});

describe("the same two layers on ONE frame", () => {
  it("stay Origin's double-Y: layer 2 on the right axis, layer 2's title on it", () => {
    useApp.setState({
      originFigures: [
        layer("L1", 1, "B", topFrame, "Time (hour)", "Load(MW)"),
        layer("L2", 2, "C", { ...topFrame }, "", "Renewable Energy Forecasts(MW)"),
      ],
    });
    useApp.getState().applyOriginFigure("L1");
    const s = useApp.getState();
    expect(s.composition).toBeNull();
    expect(s.y2Keys).toEqual([1]);
    expect(s.y2AxisLabel).toBe("Renewable Energy Forecasts(MW)");
    expect(s.xAxisLabel).toBe("Time (hour)");
  });

  it("keeps the idiom when a frame was not decoded (nothing proves two panels)", () => {
    useApp.setState({
      originFigures: [
        layer("L1", 1, "B", topFrame, "Time (hour)", "Load(MW)"),
        layer("L2", 2, "C", null, "", "Renewable Energy Forecasts(MW)"),
      ],
    });
    useApp.getState().applyOriginFigure("L1");
    expect(useApp.getState().y2Keys).toEqual([1]);
  });
});
