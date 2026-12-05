// Pass 30 U3: an Insert tool armed on a stage that cannot take it said "drag to draw a line", then the drag zoomed the
// panels. Every Insert command goes through the real command, the store and `useShapeDraw` (the one arming path).
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { buildPlotCommands } from "../../commands/plotCommands";
import { measureInsertCommands } from "../../commands/measureInsertCommands";
import { useApp } from "../../store/useApp";
import { shapeToolBlock, type StatPicksLike } from "./shapeToolGate";
import { useShapeDraw } from "./useShapeDraw";

const INSERT_IDS = ["insert-arrow", "insert-line", "insert-rect", "insert-ellipse", "insert-textbox", "insert-slope", "insert-distance", "insert-angle", "insert-scalebar"];
const all = [...buildPlotCommands(useApp.getState), ...measureInsertCommands];
const command = (id: string) => {
  const c = all.find((a) => a.id === id);
  if (!c) throw new Error(id);
  return c;
};

beforeEach(() => useApp.setState({ drawShapeKind: null, status: "", }));

describe("shapeToolBlock", () => {
  it("names a reason for every stage that is not the XY canvas, and none for the canvas", () => {
    expect(shapeToolBlock(false, false, false, false)).toBeNull();
    expect(shapeToolBlock(true, false, false, false)).toMatch(/\w/);
    expect(shapeToolBlock(false, true, false, false)).toMatch(/\w/);
    expect(shapeToolBlock(false, false, { mode: "pareto" }, false)).toMatch(/\w/);
    expect(shapeToolBlock(false, false, false, true)).toMatch(/\w/);
  });
});

describe("a flat statistics plot takes the tools", () => {
  let picks: StatPicksLike = {};
  const stat = (mode: string, facet = false) => { picks = { mode, ...(facet ? { cols: { facet: [0, "g"] } } : {}) }; };
  it.each(["box", "violin", "strip", "bar", "histogram", "qq", "cdf"])("%s: the drawing tools, no reason", (mode) => {
    stat(mode);
    for (const k of ["arrow", "line", "rect", "ellipse", "textbox", "polyline", "freehand"] as const) expect(shapeToolBlock(false, false, picks, false, k)).toBeNull();
  });
  it("measures only along a numeric axis", () => {
    stat("box");
    for (const k of ["slope", "distance", "angle", "scalebar"] as const) expect(shapeToolBlock(false, false, picks, false, k)).toMatch(/category axis/);
    stat("histogram");
    for (const k of ["slope", "distance", "angle", "scalebar"] as const) expect(shapeToolBlock(false, false, picks, false, k)).toBeNull();
  });
  it("a facet grid and a plot with no map say why", () => {
    stat("box", true);
    expect(shapeToolBlock(false, false, picks, false, "line")).toMatch(/faceted/);
    stat("lollipop");
    expect(shapeToolBlock(false, false, picks, false, "line")).toMatch(/lollipop plot has no axes/);
  });
});

describe.each(INSERT_IDS)("%s on a multi-panel page", (id) => {
  it("is refused with the reason on the status line, never armed, and no drag hint is shown", () => {
    renderHook(() => useShapeDraw(() => shapeToolBlock(false, false, false, true)));
    act(() => command(id).run());
    const s = useApp.getState();
    expect(s.drawShapeKind).toBeNull();
    expect(s.status).toMatch(/^Can't insert .* here: this page is drawn as several panels/);
    expect(s.status).not.toMatch(/Esc cancels/); // the arming hint ("drag to ...") was never shown
  });

  it("still arms on the XY canvas and shows the hint", () => {
    renderHook(() => useShapeDraw(() => shapeToolBlock(false, false, false, false)));
    act(() => command(id).run());
    expect(useApp.getState().drawShapeKind).not.toBeNull();
    expect(useApp.getState().status).toMatch(/Esc cancels/);
  });
});

describe("each other stage that draws its own plot", () => {
  it.each([["aux", 0], ["polar", 1], ["stat", 2]] as const)("%s refuses Line", (_n, at) => {
    const flags: (false | { mode: string })[] = [false, false, false];
    flags[at] = at === 2 ? { mode: "pareto" } : (true as never);
    renderHook(() => useShapeDraw((k) => shapeToolBlock(!!flags[0], !!flags[1], flags[2], false, k)));
    act(() => command("insert-line").run());
    expect(useApp.getState().drawShapeKind).toBeNull();
    expect(useApp.getState().status).toMatch(/^Can't insert a line here: /);
  });
});
