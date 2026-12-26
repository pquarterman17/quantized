// A title Origin hides is applied as NO title, through the path a user takes (a figure entry ->
// `applyOriginFigure`): single layer, double-Y, stacked panels. The importer's proof is the wire
// flag `<axis>_title_hidden`; an unproven empty title keeps the data-derived label. The user's own
// title typed afterwards replaces the blank one. F-330 to F-334.

import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { SpatialComposition } from "../lib/composition";
import { BLANK_TITLE } from "../lib/sharedAxisTitle";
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

const frame = { left: 548, top: 96, right: 6572, bottom: 2081 };
const lowFrame = { left: 548, top: 2320, right: 6572, bottom: 4305 };
const layer = (id: string, n: number, y: string, extra: Partial<OriginFigure>, fr = frame, name?: string) => ({
  id, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: {
    name: name ?? "fig", layer: n, frame: fr, x_from: 0, x_to: 3, x_log: false, y_from: 0, y_to: 20, y_log: false,
    n_curves: 1, annotations: [] as string[], x_title: "", y_title: "", curves: [{ book: "B1", x: "A", y }], ...extra,
  } as OriginFigure,
});
const HID = { x_title_hidden: true, y_title_hidden: true } as const;

beforeEach(() => {
  useApp.setState({
    datasets, activeId: null, history: [], future: [], macroSteps: [],
    xKey: null, yKeys: null, y2Keys: null, hiddenChannels: [], composition: null, stackMode: false,
    xAxisLabel: "stale", yAxisLabel: "stale", y2AxisLabel: "stale",
  });
});

describe("a single layer", () => {
  it("stores the blank title for a proven-hidden axis and auto for an unproven one", () => {
    useApp.setState({ originFigures: [layer("A", 1, "B", { ...HID }, frame, "gA"), layer("B", 1, "B", {}, frame, "gB"), layer("C", 1, "B", { x_title: "Field (T)", ...HID }, frame, "gC")] });
    useApp.getState().applyOriginFigure("A");
    expect(useApp.getState()).toMatchObject({ xAxisLabel: BLANK_TITLE, yAxisLabel: BLANK_TITLE });
    useApp.getState().applyOriginFigure("B");
    expect(useApp.getState()).toMatchObject({ xAxisLabel: "", yAxisLabel: "" });
    useApp.getState().applyOriginFigure("C"); // the importer sends no text for a hidden axis; a shown one keeps it
    expect(useApp.getState().xAxisLabel).toBe("Field (T)");
  });

  it("writes the Show title switch beside the old mark, and a later figure does not inherit it", () => {
    useApp.setState({ originFigures: [layer("A", 1, "B", { ...HID }, frame, "gA"), layer("B", 1, "B", {}, frame, "gB")] });
    useApp.getState().applyOriginFigure("A");
    expect(useApp.getState().axisLabelStyles).toMatchObject({ x: { look: { hide: true } }, y: { look: { hide: true } } });
    useApp.getState().applyOriginFigure("B");
    expect(useApp.getState().axisLabelStyles.x).toBeUndefined();
    expect(useApp.getState().axisLabelStyles.y).toBeUndefined();
  });

  it("a title typed afterwards replaces the blank one", () => {
    useApp.setState({ originFigures: [layer("A", 1, "B", { ...HID }, frame, "gA")] });
    useApp.getState().applyOriginFigure("A");
    useApp.getState().setXAxisLabel("Field (T)");
    expect(useApp.getState().xAxisLabel).toBe("Field (T)");
  });
});

describe("a double-Y window on one frame", () => { // layer 2 has its own range: on layer 1's it would be the same axis (originSharedAxes)
  it("keeps the shown x title of the layer that shows it, and blanks the right title both objects hide", () => {
    useApp.setState({
      originFigures: [
        layer("L1", 1, "B", { x_title: "Time (hour)", y_title: "Load(MW)" }),
        layer("L2", 2, "C", { ...HID, y_to: 40, y2_title_hidden: true }),
      ],
    });
    useApp.getState().applyOriginFigure("L1");
    const s = useApp.getState();
    expect(s.y2Keys).toEqual([1]);
    expect(s).toMatchObject({ xAxisLabel: "Time (hour)", yAxisLabel: "Load(MW)", y2AxisLabel: BLANK_TITLE });
  });

  it("blanks the shared x title only when both layers hide it; a layer that does not prove it keeps auto", () => {
    useApp.setState({ originFigures: [layer("L1", 1, "B", { x_title_hidden: true }), layer("L2", 2, "C", { x_title_hidden: true, y_to: 40 })] });
    useApp.getState().applyOriginFigure("L1");
    expect(useApp.getState().xAxisLabel).toBe(BLANK_TITLE);
    useApp.setState({ originFigures: [layer("L1", 1, "B", { x_title_hidden: true }), layer("L2", 2, "C", { y_to: 40 })] });
    useApp.getState().applyOriginFigure("L1");
    expect(useApp.getState().xAxisLabel).toBe("");
  });

  it("a right title only one object hides is auto, never blank", () => {
    useApp.setState({ originFigures: [layer("L1", 1, "B", {}), layer("L2", 2, "C", { y_to: 40, y2_title_hidden: true })] });
    useApp.getState().applyOriginFigure("L1");
    expect(useApp.getState().y2AxisLabel).toBe("");
  });
});

describe("stacked panels", () => {
  const panels = (): SpatialComposition["panels"] => {
    const c = useApp.getState().composition;
    return c && "panels" in c ? (c as SpatialComposition).panels : [];
  };
  it("a hidden y title is the blank title of its panel; an unproven one stays auto; x stays null when empty", () => {
    useApp.setState({
      originFigures: [
        layer("L1", 1, "B", { x_title_hidden: true, y_title_hidden: true }),
        layer("L2", 2, "C", { x_title: "Time (hour)" }, lowFrame),
      ],
    });
    useApp.getState().applyOriginFigure("L1");
    expect(panels().map((p) => p.xAxisLabel)).toEqual([null, "Time (hour)"]);
    expect(panels().map((p) => p.yAxisLabel)).toEqual([BLANK_TITLE, undefined]);
  });
});
