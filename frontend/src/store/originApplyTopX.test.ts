// F-1662: the upper layer of a top-X window is drawn on the lower layer's X, with EVERYTHING it holds: a line at 0.5 of the top axis
// (0 to 1) stands at 50 of the bottom one (0 to 100). What cannot be mapped keeps the two layers two panels.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { topForward } from "../lib/axisTop";
import { overlayTopXPair } from "../lib/originOverlayFigure";
import { MAPPED } from "../lib/originTopX";
import type { Dataset, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const FRAME = { left: 100, top: 100, right: 900, bottom: 500 };
const datasets: Dataset[] = [1, 2].map((i) => ({
  id: `d${i}`, name: `P:B${i}`,
  data: {
    time: [0, 0.25, 1], values: [[1, 0.1, 0.2, 0.3], [2, 0.1, 0.2, 0.3], [3, 0.1, 0.2, 0.3]], labels: ["y", "ex", "lo", "hi"], units: ["", "", "", ""],
    metadata: { origin_book: `B${i}`, x_column_name: "A", origin_column_names: ["B", "C", "D", "E"] },
  },
}));
const layer = (n: number, over: Partial<OriginFigure>) => ({
  id: `L${n}`, stem: "P", datasetId: over.curves?.[0].book === "B1" ? "d1" : `d${n}`, siblingIds: ["d1", "d2"],
  figure: {
    name: "G", layer: n, frame: FRAME, page: { width: 1000, height: 1000 }, x_from: 0, x_to: 100, x_log: false, y_from: 0, y_to: 10, y_log: false,
    n_curves: 1, annotations: [], curves: [{ book: `B${n}`, x: "A", y: "B" }], ...over,
  } as OriginFigure,
});
/** One of everything a layer can hold at an x of its own. */
const MARKS: Partial<OriginFigure> = {
  annotations: ["peak"], annotation_marks: [{ text: "peak", x: 0.5, y: 5 }],
  ref_lines: [{ axis: "x", value: 0.5 }, { axis: "y", value: 5 }, { axis: "x", edge: "to" }],
  region_shades: [{ x1: 0.2, x2: 0.4, y1: 0, y2: 10, fill: "#ff0000" }],
  drawn_shapes: [{ kind: "line", x1: 0.1, y1: 0, x2: 0.9, y2: 10 }, { kind: "curve", x1: 0.1, y1: 0, x2: 0.3, y2: 5, pts: [[0.1, 0], [0.2, 5], [0.3, 0]] }],
  data_marks: [{ kind: "arrow", x1: 0.6, y1: 5, x2: 0.7, y2: 5 }],
};
const app = () => useApp.getState();
function draw(up: Partial<OriginFigure>, low: Partial<OriginFigure> = {}) {
  useApp.setState({ originFigures: [layer(1, low), layer(2, { x_to: 1, ...MARKS, ...up })] });
  app().applyOriginFigure("L1");
  return app();
}
const near = (v: number | undefined, to: number) => expect(v).toBeCloseTo(to, 9);

beforeEach(() => useApp.setState({
  datasets, activeId: null, history: [], future: [], macroSteps: [], annotations: [], refLines: [], regionShades: [], shapes: [],
  yKeys: null, y2Keys: null, composition: null, stackMode: false,
}));

describe("a top-X layer's own objects stand at their place on its axis", () => {
  it.each([["its own Y scale", 50, "y2", 1], ["the lower layer's Y", 10, "y", undefined]] as const)("with %s", (_name, y_to, side, axis) => {
    const s = draw({ y_to });
    expect(s.xLim).toEqual([0, 100]);
    expect(s.y2Keys).toEqual(y_to === 50 ? [1] : null);
    near(s.annotations[0].x, 50);
    expect(s.annotations[0].axis || undefined).toBe(axis);
    expect(s.refLines.map((r) => [r.axis, r.value, r.edge])).toEqual([["x", 50, undefined], [side, 5, undefined], ["x", 100, "to"]]);
    near(s.regionShades[0].x1, 20);
    near(s.regionShades[0].x2, 40);
    // a shape is drawn on the left axis: the same height of the frame there
    const k = 10 / y_to;
    const [mark, line, curve] = s.shapes;
    near(mark.x1, 60); near(mark.x2, 70); near(mark.y1, 5 * k);
    near(line.x1, 10); near(line.x2, 90); near(line.y2, 10 * k);
    curve.pts!.forEach(([x, y], i) => { near(x, 10 * (i + 1)); near(y, i === 1 ? 5 * k : 0); });
  });

  it("the lower layer's own objects do not move", () => {
    const s = draw({ annotations: [], annotation_marks: [], ref_lines: [], region_shades: [], drawn_shapes: [], data_marks: [] }, { ref_lines: [{ axis: "x", value: 7 }], drawn_shapes: [{ kind: "line", x1: 3, y1: 1, x2: 4, y2: 2 }] });
    expect(s.refLines.map((r) => r.value)).toEqual([7]);
    expect(s.shapes.map((x) => [x.x1, x.y1, x.x2, x.y2])).toEqual([[3, 1, 4, 2]]);
  });

  it("a top axis that runs right to left turns them with the curve", () => {
    const s = draw({ x_from: 1, x_to: 0 });
    const shown = s.datasets.find((d) => d.id === s.activeId)!.data;
    expect(shown.time.slice(-3)).toEqual([100, 75, 0]);
    near(s.annotations[0].x, 50);
    near(s.regionShades[0].x1, 60); // 0.4 and 0.2 change places
    near(s.regionShades[0].x2, 80);
    near(topForward(s.xFmt.top!, 100), 0);
    near(topForward(s.xFmt.top!, 0), 1);
  });

  it("an X error bar is a length: scaled with the axis, its two sides exchanged on a turned one", () => {
    const curves = [{ book: "B2", x: "A", y: "B", xErrPlus: "E", xErrMinus: "D" }] as OriginFigure["curves"];
    const bars = (turn: Partial<OriginFigure>) => {
      const s = draw({ curves, ...turn });
      const d = s.datasets.find((x) => x.id === s.activeId)!.data;
      const roles = d.metadata!.origin_overlay_error_roles as { channel: number; side: string; axis: string }[];
      return Object.fromEntries(roles.map((r) => [r.side, d.values.at(-1)![r.channel]]));
    };
    near(bars({})["+"], 30); near(bars({})["-"], 20);
    const turned = bars({ x_from: 1, x_to: 0 });
    near(turned["-"], 30); near(turned["+"], 20);
    expect(datasets[1].data.values[0]).toEqual([1, 0.1, 0.2, 0.3]); // the book itself is untouched
  });

  it.each([["two sheets", "B2", "B"], ["one sheet", "B1", "C"]])("a double-Y pair's upper layer (%s) has its drawn lines too, at the same height of the left axis", (_name, book, y) => {
    const s = draw({ x_to: 100, y_to: 50, curves: [{ book, x: "A", y }], drawn_shapes: [{ kind: "line", x1: 10, y1: 0, x2: 90, y2: 25 }], data_marks: [] });
    expect(s.activeId === "d1").toBe(book === "B1"); // no overlay for one sheet
    expect(s.shapes.map((x) => [x.x1, x.y1, x.x2, x.y2])).toEqual([[10, 0, 90, 5]]);
  });
});

describe("what cannot be mapped keeps two panels", () => {
  const panels = () => { const c = app().composition; return c?.kind === "spatial" ? c.panels : []; };
  it.each([
    ["a logarithmic top X", { x_from: 0.1, x_log: true }],
    ["a top X of another scale type", { x_from: 0.1, x_scale_type: "reciprocal" }],
    ["a turned layer", { axes_exchanged: true }],
    ["an arrow plot", { curves: [{ book: "B2", x: "A", y: "B", vector: { x2: "C", y2: "D" } }] }],
    ["a histogram", { curves: [{ book: "B2", x: "A", y: "B", plotType: "histogram" }] }],
  ] as [string, Partial<OriginFigure>][])("%s", (_name, up) => {
    draw({ y_to: 50, ...up });
    expect(overlayTopXPair([layer(1, {}), layer(2, { x_to: 1, y_to: 50, ...up })])).toBeNull();
    expect(panels()).toHaveLength(2);
    expect(panels()[1].xLim).toEqual([up.x_from ?? 0, 1]);
    expect(panels()[1].refLines?.[0].value).toBe(up.x_log || !("axes_exchanged" in up) ? 0.5 : undefined);
  });
  it("a logarithmic bottom X", () => {
    draw({ y_to: 50 }, { x_from: 1, x_log: true });
    expect(panels()).toHaveLength(2);
  });
});

it("every member of OriginFigure that holds an x is mapped, or belongs to a layer that is refused or to the axis itself", () => {
  const src = readFileSync(join(__dirname, "../lib/originFigureTypes.ts"), "utf8");
  const body = src.slice(src.indexOf("export interface OriginFigure {")).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const members = [...body.slice(0, body.indexOf("\n}")).matchAll(/^ {2}(\w+)\??:([\s\S]*?);\s*$(?=\n {2}\w|\n*$(?![\s\S]))/gm)].map((m) => [m[1], m[2]]);
  expect(members.length).toBeGreaterThan(60);
  const holds = members.filter(([, type]) => /\bx\d?\??\s*:|\bpts\b|axis\s*:\s*"x"/.test(type)).map(([name]) => name);
  const NOT_AN_X_OF_ITS_AXIS = ["tick_decimals"]; // { x?: digits }
  const REFUSED = ["stat_brackets", "tick_names", "typed_ticks"]; // `mapsToHostX`
  expect(holds.filter((n) => ![...MAPPED, ...NOT_AN_X_OF_ITS_AXIS, ...REFUSED].includes(n))).toEqual([]);
  expect(MAPPED.filter((n) => !holds.includes(n))).toEqual([]);
});
