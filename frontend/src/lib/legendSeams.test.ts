// One table for the two stored forms a legend's place can take, through every seam that saves or sends it: the plot
// view, a plot recipe, a Graph Builder block, a copied graph format, a saved project and the export requests. A place
// set by hand is `legendXY` (lib/legendHand); "above the frame" is `legendFrameXY` (lib/legendAbove).

import { describe, expect, it } from "vitest";

import { captureExtras, sanitizeExtras } from "./graphFormatExtras";
import { viewOverrides } from "./figureViewOverrides";
import { legendBoxStyle } from "../components/Stage/useLegendBox";
import { parseRecipe } from "./plotRecipeIO";
import { buildDecorBlock, validateDecorBlock } from "./plotspec2";
import { defaultPlotView, type PlotView } from "./plotview";
import { sanitizePlotView } from "./plotviewRead";
import { polarLegendWire } from "./polarLegendWire";
import { figureBlockFromSpec } from "./reportBlocks";
import { encodePersistedCells } from "./nonFiniteCells";
import { parseWorkspace, serializeWorkspace } from "./workspace";

type Place = Pick<PlotView, "legendXY" | "legendFrameXY">;
const HAND: Place = { legendXY: [0.95, 0.05, 1, 0], legendFrameXY: null };
const ABOVE: Place = { legendXY: null, legendFrameXY: [0.5, -1] };
const json = <T,>(v: T): unknown => JSON.parse(JSON.stringify(v));
const view = (at: Place): PlotView => ({ ...defaultPlotView(), showLegend: true, ...at });
const pick = (v: Partial<Place> | undefined): Place => ({ legendXY: v?.legendXY ?? null, legendFrameXY: v?.legendFrameXY ?? null });

const SEAMS: Record<string, (at: Place) => Place> = {
  "plot view": (at) => pick(sanitizePlotView(json(view(at)))),
  "plot recipe": (at) =>
    pick(parseRecipe(JSON.stringify({ id: "r", name: "R", schemaVersion: 1, technique: "generic", signature: [], mapping: { xId: null, yIds: [], y2Ids: [], groupId: null, facetId: null }, visual: at })).visual as Partial<Place>),
  "Graph Builder block": (at) => {
    const read = validateDecorBlock(json(buildDecorBlock([], [], { pos: "ne", xy: at.legendXY, frameXY: at.legendFrameXY, title: null })))?.legend;
    return pick({ legendXY: read?.xy, legendFrameXY: read?.frameXY });
  },
  "copied graph format": (at) => pick(sanitizeExtras(json(captureExtras(view(at), "theme")))),
  "saved project": (at) => {
    const win = { id: "w1", kind: "plot", datasetId: "d1", title: "W", view: view(at) };
    const data = { time: [0, 1], values: [[1], [2]], labels: ["a"], units: [""], metadata: {} };
    const text = serializeWorkspace({ datasets: [{ id: "d1", name: "D", data }], plotWindows: [win] } as unknown as Parameters<typeof serializeWorkspace>[0]);
    const back = parseWorkspace(text, { width: 5000, height: 5000 }).plotWindows[0];
    return pick((back as unknown as { view: Place }).view);
  },
};

describe.each(Object.entries(SEAMS))("%s", (_name, through) => {
  it.each([["a hand place", HAND], ["above the frame", ABOVE]])("keeps %s", (_kind, at) => {
    expect(through(at)).toEqual(at);
  });
});

const WIRES: Record<string, (at: Place) => unknown> = {
  "X-Y export request": (at) => viewOverrides({ ...view(at) } as unknown as Parameters<typeof viewOverrides>[0])?.legend,
  "polar export request": (at) => polarLegendWire(view(at), [0]).legend,
};

describe.each(Object.entries(WIRES))("%s", (_name, wire) => {
  // `axes` with a `pin`: v0.61.0 knows `axes` and ignores the pin, so a figure saved with one still renders there
  it("sends a hand place as its pinned point", () => expect(wire(HAND)).toEqual({ show: true, loc: "axes", anchor: [0.95, 0.05], pin: [1, 0] }));
  // under a place v0.61.0 draws whole without reading the anchor: a report keeps its request, and that release may open it
  it("sends above the frame under a place every release knows", () => expect(wire(ABOVE)).toEqual({ show: true, loc: _name.startsWith("polar") ? "auto" : "outside top", anchor: [0.5, -1] }));
});

// a report keeps the export request it was sent with, and saves it as it is: v0.61.0 took `axes` and -1 for a point two frames up
it("a figure sent to a report holds no place an older release would misread", () => {
  const spec = { overrides: viewOverrides({ ...view(ABOVE) } as unknown as Parameters<typeof viewOverrides>[0]) } as never;
  const saved = JSON.parse(JSON.stringify(figureBlockFromSpec(spec, "Fig", ""), encodePersistedCells)) as { spec: { overrides: { legend: unknown } } };
  expect(saved.spec.overrides.legend).toEqual({ show: true, loc: "outside top", anchor: [0.5, -1] });
});

describe("the box on screen", () => {
  it("is placed by a hand place", () => expect(legendBoxStyle(HAND.legendFrameXY, HAND.legendXY, null)).toMatchObject({ width: "max-content" }));
});
