// The auto legend never sits on a results table, another graph layer or a note (a fit label), and
// the export follows through `data-lc-fresh` (lib/liveLegendCorner).
import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { placeLegend } from "./legendAutoPlace";
import { frameObstacles, legendSpots, OBSTACLE, withObstacles } from "./legendObstacles";
import { withLiveLegendCorner } from "./liveLegendCorner";
import { noteBoxes } from "./uplotAnnotations";
import type { FigureSpec } from "./api/figures";

/** A 400×300 frame at the page origin; one series of low points along the bottom, so every spot is data-free up top. */
function plot(): uPlot {
  const xs = Array.from({ length: 21 }, (_, i) => i * 5);
  return {
    data: [xs, xs.map(() => 2)],
    series: [{}, { show: true, scale: "y" }],
    valToPos: (v: number, key: string) => (key === "x" ? (v / 100) * 400 : 300 - (v / 100) * 300),
    bbox: { left: 0, top: 0, width: 400, height: 300 },
    over: { getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) },
  } as unknown as uPlot;
}

function stageWith(cls = "auto"): HTMLElement {
  const stage = document.createElement("div");
  stage.className = "qzk-stage";
  const box = document.createElement("div");
  box.className = `qzk-legend ${cls}`;
  Object.defineProperty(box, "offsetWidth", { value: 120 });
  Object.defineProperty(box, "offsetHeight", { value: 60 });
  stage.appendChild(box);
  return stage;
}

function addTable(stage: HTMLElement, r: { left: number; top: number; width: number; height: number }): void {
  const el = document.createElement("div");
  el.setAttribute("data-layer-kind", "table");
  el.getBoundingClientRect = () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) });
  stage.appendChild(el);
}

describe("withObstacles", () => {
  it("charges a spot an obstacle overlaps more than any plot's points", () => {
    const spots = legendSpots(400, 300, 100, 50);
    const counts = { ne: 0, nw: 0, se: 0, sw: 0, nc: 0, sc: 0 };
    const out = withObstacles(counts, [{ x0: 300, y0: 0, x1: 400, y1: 100 }], 400, 300, 100, 50);
    expect(out.ne).toBe(OBSTACLE);
    expect([out.nw, out.se, out.sw, out.nc, out.sc]).toEqual([0, 0, 0, 0, 0]);
    expect(spots.ne.x0).toBe(300);
    expect(withObstacles(counts, [], 400, 300, 100, 50)).toBe(counts);
  });
});

describe("placeLegend with a results table or a fit label", () => {
  it("clear plot: the auto legend takes the top right", () => {
    const stage = stageWith();
    placeLegend(plot(), stage);
    expect(stage.dataset.lc).toBe("ne");
  });

  it("a results table over the top right moves the legend off it, on screen and for the export", () => {
    const stage = stageWith();
    addTable(stage, { left: 270, top: 10, width: 120, height: 200 });
    placeLegend(plot(), stage);
    expect(stage.dataset.lc).not.toBe("ne");
    expect(stage.dataset.lcFresh).toBe(stage.dataset.lc);
    // the export follows the same choice
    const spec = { overrides: { legend: { show: true, loc: "auto" } } } as unknown as FigureSpec;
    const host = document.createElement("div");
    host.appendChild(stage);
    stage.querySelector(".qzk-legend")!.classList.add("auto");
    const loc = withLiveLegendCorner(spec, host).overrides?.legend?.loc;
    expect(loc).not.toBe("upper right");
    expect(loc).not.toBe("auto");
  });

  it("a fit label box over the top right moves it too", () => {
    const stage = stageWith();
    const u = plot();
    noteBoxes.set(u, [{ left: 250, top: 5, width: 140, height: 80 }]);
    placeLegend(u, stage);
    expect(stage.dataset.lc).not.toBe("ne");
  });

  it("a table over every spot still places the legend (fewest points, no crash)", () => {
    const stage = stageWith();
    addTable(stage, { left: 0, top: 0, width: 400, height: 300 });
    placeLegend(plot(), stage);
    expect(["ne", "nw", "se", "sw", "nc", "sc"]).toContain(stage.dataset.lc);
  });

  it("frameObstacles reads layer boxes in frame px", () => {
    const stage = stageWith();
    addTable(stage, { left: 50, top: 20, width: 100, height: 40 });
    const over = { getBoundingClientRect: () => ({ left: 10, top: 5 }) } as unknown as HTMLElement;
    expect(frameObstacles(stage, over, [])).toEqual([{ x0: 40, y0: 15, x1: 140, y1: 55 }]);
  });
});
