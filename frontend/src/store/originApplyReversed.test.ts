// An axis Origin draws right to left (ledger F-340) through the REAL apply and the REAL view gestures.
// The decode stores such a layer as from > to; the apply must turn it into ASCENDING limits plus the
// reversed flag (`PlotView.xReversed`, `AxisFormat.reverse`), because every gesture (box zoom, wheel,
// keyboard pan, Autoscale, Reset) writes ascending limits or none, and a descending pair came back
// mirrored on the first zoom. A forward figure opened after a reversed one must start forward.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { SpatialComposition } from "../lib/composition";
import { createFigureDocument } from "../lib/figureDocument";
import type { PlotPayload } from "../lib/plotdata";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { buildOpts } from "../lib/uplotOpts";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const book = (name: string, scale: number): DataStruct => ({
  time: [3, 5, 8, 11, 13],
  values: [[scale], [2 * scale], [3 * scale], [2 * scale], [scale]],
  labels: [`${name} y`],
  units: [""],
  metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B"] },
});
const datasets: Dataset[] = [
  { id: "d1", name: "P:B1", data: book("B1", 0.1) },
  { id: "d2", name: "P:B2", data: book("B2", 0.2) },
  { id: "d3", name: "P:B3", data: book("B3", 1.5) },
];
const ids = datasets.map((d) => d.id);
const frame = { left: 10, top: 10, right: 90, bottom: 90 };

const layer = (id: string, n: number, books: string[], over: Partial<OriginFigure> = {}) => ({
  id, stem: "P", datasetId: `d${books[0].slice(1)}`, siblingIds: ids,
  figure: {
    name: `G${id}`, layer: n, frame, x_from: 3, x_to: 13, x_log: false, y_from: 0, y_to: n === 1 ? 1 : 2, y_log: false,
    n_curves: books.length, annotations: [] as string[],
    curves: books.map((b) => ({ book: b, x: "A", y: "B" })),
    ...over,
  } as OriginFigure,
});
// the decode's form of a drawn-reversed axis: from > to, a negative step
const REV_X = { x_from: 13, x_to: 3, x_step: -2 };
const REV_Y = { y_from: 1, y_to: 0, y_step: -0.25 };

const apply = (figs: ReturnType<typeof layer>[], id = "L1") => {
  useApp.setState({ originFigures: figs });
  useApp.getState().applyOriginFigure(id);
  return useApp.getState();
};
const bounds = (xLim: [number, number] | null, yLim: [number, number] | null = [0, 1]) => ({ xLim, yLim });
const payload: PlotPayload = { data: [[3, 8, 13], [1, 2, 1]], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" };
/** The direction uPlot is built with for the store's current X view. */
const xDir = () => {
  const s = useApp.getState();
  const lim = s.xLim && s.xLim[0] !== null && s.xLim[1] !== null ? (s.xLim as [number, number]) : null;
  const opts = buildOpts(payload, {
    width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(),
    ...(lim ? { xLim: lim } : {}), xReversed: s.xReversed,
  });
  return opts.scales?.x?.dir;
};

beforeEach(() => {
  useApp.setState({
    datasets, activeId: null, history: [], future: [], macroSteps: [], viewHistory: [], viewFuture: [],
    xKey: null, yKeys: null, y2Keys: null, hiddenChannels: [], xReversed: false, xLim: null, yLim: null,
    xFmt: { mode: "auto" }, yFmt: { mode: "auto" }, y2Fmt: null,
  } as never);
});

describe("a reversed X through the real apply", () => {
  it("applies ascending limits, a positive step and the reversed flag", () => {
    const s = apply([layer("L1", 1, ["B1"], REV_X)]);
    expect(s.xLim).toEqual([3, 13]);
    expect(s.xStep).toBe(2);
    expect(s.xReversed).toBe(true);
    expect(xDir()).toBe(-1);
  });

  it.each([
    ["box zoom", () => useApp.getState().recordView(bounds([3, 13]), bounds([8, 12]))],
    ["wheel zoom", () => useApp.getState().recordView(bounds([3, 13]), bounds([4.5, 11.5]))],
    ["keyboard pan", () => useApp.getState().recordView(bounds([3, 13]), bounds([5, 15]))],
  ])("keeps the direction through a %s", (_name, gesture) => {
    apply([layer("L1", 1, ["B1"], REV_X)]);
    gesture();
    expect(useApp.getState().xReversed).toBe(true);
    expect(xDir()).toBe(-1); // the plot still runs high to low
  });

  it("keeps it through Autoscale, Reset and Back", () => {
    apply([layer("L1", 1, ["B1"], REV_X)]);
    useApp.getState().recordView(bounds([3, 13]), bounds([8, 12]));
    useApp.getState().backView(); // the zoom is undone
    expect(useApp.getState().xLim).toEqual([3, 13]);
    expect(useApp.getState().xReversed).toBe(true);
    useApp.getState().recordView(bounds([3, 13]), bounds([8, 12]));
    useApp.getState().setXLim(null); // the context menu's Autoscale X
    expect(useApp.getState().xLim).toBeNull();
    expect(xDir()).toBe(-1);
    useApp.getState().recordView(bounds([8, 12]), { xLim: null, yLim: null }); // Reset view
    expect(useApp.getState().xReversed).toBe(true);
    expect(xDir()).toBe(-1);
  });

  it("opening a forward figure after a reversed one starts forward", () => {
    apply([layer("L1", 1, ["B1"], REV_X), layer("L2", 1, ["B2"])]);
    expect(useApp.getState().xReversed).toBe(true);
    useApp.getState().applyOriginFigure("L2");
    expect(useApp.getState().xReversed).toBe(false);
    expect(useApp.getState().xLim).toEqual([3, 13]);
    expect(xDir()).toBe(1);
  });

  it("survives a .dwk round trip", () => {
    const s = apply([layer("L1", 1, ["B1"], REV_X)]);
    const view = { ...defaultPlotView(), xLim: s.xLim, xReversed: s.xReversed, xStep: s.xStep };
    const document = createFigureDocument({ id: "f1", name: "W", datasetId: "d1", view, groupKey: null, facetKey: null });
    const win: PlotWindow = {
      id: "w1", kind: "plot", title: "W", datasetId: "d1", geometry: { x: 1, y: 2, w: 300, h: 200 },
      z: 1, winState: "normal", view, document, bg: "theme", linkGroup: null, pinned: false,
    };
    const text = serializeWorkspace({ datasets: [datasets[0]], plotWindows: [win], focusedWindowId: "w1" } as never);
    const back = parseWorkspace(text as never, { width: 5000, height: 5000 } as never);
    expect(back.plotWindows[0].view).toMatchObject({ xLim: [3, 13], xReversed: true });
  });
});

describe("a reversed Y through the real apply", () => {
  it("applies ascending limits, a positive step and the axis format's reverse flag", () => {
    const s = apply([layer("L1", 1, ["B1"], REV_Y)]);
    expect(s.yLim).toEqual([0, 1]);
    expect(s.yStep).toBe(0.25);
    expect(s.yFmt.reverse).toBe(true);
    expect(s.xReversed).toBe(false);
  });

  it("keeps the flag through a zoom, Back, Autoscale and Reset", () => {
    apply([layer("L1", 1, ["B1"], REV_Y)]);
    useApp.getState().recordView(bounds([3, 13], [0, 1]), bounds([3, 13], [0.2, 0.6]));
    expect(useApp.getState().yFmt.reverse).toBe(true);
    useApp.getState().backView();
    expect(useApp.getState().yFmt.reverse).toBe(true);
    useApp.getState().setYLim(null);
    useApp.getState().recordView(bounds([3, 13], [0, 1]), { xLim: null, yLim: null });
    expect(useApp.getState().yFmt.reverse).toBe(true);
  });

  it("a forward figure afterwards clears it", () => {
    apply([layer("L1", 1, ["B1"], REV_Y), layer("L2", 1, ["B2"])]);
    expect(useApp.getState().yFmt.reverse).toBe(true);
    useApp.getState().applyOriginFigure("L2");
    expect(useApp.getState().yFmt.reverse).toBeUndefined();
  });
});

describe("a cross-book double-Y pair", () => {
  const pair = (left: Partial<OriginFigure>, right: Partial<OriginFigure>) => [
    layer("L1", 1, ["B1", "B2"], { name: "Pair", ...left }),
    layer("L2", 2, ["B3"], { name: "Pair", x_from: left.x_from ?? 3, x_to: left.x_to ?? 13, ...right }),
  ];

  it("reverses the right axis alone, with its own ascending limits", () => {
    const s = apply(pair({}, { y_from: 2, y_to: 0, y_step: -0.5 }));
    expect(s.y2Keys).toEqual([2]);
    expect(s.yLim).toEqual([0, 1]);
    expect(s.y2Lim).toEqual([0, 2]);
    expect(s.y2Step).toBe(0.5);
    expect(s.yFmt.reverse).toBeUndefined();
    expect(s.y2Fmt?.reverse).toBe(true);
  });

  it("reverses the left axis without dragging the right one along", () => {
    const s = apply(pair(REV_Y, {}));
    expect(s.yFmt.reverse).toBe(true);
    expect(s.y2Fmt?.reverse).toBeFalsy(); // an explicit y2 format: a null one would inherit the left's flag
    expect(s.y2Fmt).not.toBeNull();
  });

  it("reverses X for the pair", () => {
    const s = apply(pair(REV_X, {}));
    expect(s.xLim).toEqual([3, 13]);
    expect(s.xReversed).toBe(true);
  });
});

describe("a spatial page keeps each panel's own pair and starts the graph-level flags forward", () => {
  it("a previous reversed single plot does not leak its flags into the panels", () => {
    apply([layer("L1", 1, ["B1"], { ...REV_X, ...REV_Y })]);
    expect(useApp.getState().xReversed).toBe(true);
    expect(useApp.getState().yFmt.reverse).toBe(true);
    const page = [
      layer("P1", 1, ["B1"], { name: "Page", ...REV_X }),
      layer("P2", 2, ["B2"], { name: "Page", frame: { left: 100, top: 10, right: 190, bottom: 90 } }),
    ];
    useApp.setState({ originFigures: page });
    useApp.getState().applyOriginFigure("P1");
    const s = useApp.getState();
    const panels = s.composition && "panels" in s.composition ? (s.composition as SpatialComposition).panels : [];
    expect(panels).toHaveLength(2);
    expect(panels[0].xLim).toEqual([13, 3]); // the panel keeps the descending pair, drawn by its own scale
    expect(panels[1].xLim).toEqual([3, 13]);
    expect(s.xReversed).toBe(false);
    expect(s.yFmt.reverse).toBeUndefined();
  });
});

describe("the Stat Stage cannot draw a reversed axis, and says so", () => {
  const violin = (over: Partial<OriginFigure>) =>
    layer("V1", 1, ["B1"], { curves: [{ book: "B1", x: "", y: "B", plotType: "violin" }], ...over });
  const messages = () => useToasts.getState().toasts.map((t) => t.msg);

  it("a reversed axis of a Stat Stage figure is named in a notice", () => {
    useToasts.setState({ toasts: [] });
    apply([violin(REV_Y)], "V1");
    expect(useApp.getState().statMode).toBe(true);
    expect(messages().some((m) => /reversed in Origin; the Stat Stage draws it forward/.test(m))).toBe(true);
  });

  it("NEG: a ridgeline's stacking axis (X) is reversed by Origin's template and gets no notice", () => {
    useToasts.setState({ toasts: [] });
    apply([violin({ ...REV_X, curves: [{ book: "B1", x: "", y: "B", plotType: "ridgeline" }] })], "V1");
    expect(useApp.getState().statMode).toBe(true);
    expect(messages().some((m) => /reversed in Origin/.test(m))).toBe(false);
  });

  it("NEG: a forward Stat Stage figure gets no such notice", () => {
    useToasts.setState({ toasts: [] });
    apply([violin({})], "V1");
    expect(messages().some((m) => /reversed in Origin/.test(m))).toBe(false);
  });
});
