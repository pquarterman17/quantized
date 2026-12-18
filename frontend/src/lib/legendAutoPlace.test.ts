// Plot audit round 2: the "auto" legend sits in the least-occupied corner of
// the plot frame, and measures its outside column for the stage's CSS.
import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { chipDodge, cornerCounts, drawnPoints, NARROW_FRAME, TINY_FRAME, pickChipCorner, pickCorner, pickReadoutCorner, placeLegend } from "./legendAutoPlace";

/** A 400×300 frame whose scales map data 0..100 straight onto it (y up). */
function fakePlot(series: (number | null)[][], xs: number[], show: boolean[] = series.map(() => true)): uPlot {
  return {
    data: [xs, ...series],
    series: [{}, ...series.map((_, i) => ({ show: show[i], scale: "y" }))],
    valToPos: (v: number, key: string) => (key === "x" ? (v / 100) * 400 : 300 - (v / 100) * 300),
    over: { getBoundingClientRect: () => ({ width: 400, height: 300 }) },
  } as unknown as uPlot;
}

describe("cornerCounts / pickCorner", () => {
  it("counts the points under a box in each corner", () => {
    const pts: [number, number][] = [[390, 10], [395, 20], [10, 290]];
    expect(cornerCounts(pts, 400, 300, 100, 50)).toEqual({ ne: 2, nw: 0, se: 0, sw: 1 });
  });

  it("prefers top right on a tie, and keeps the current corner unless another is clearly emptier", () => {
    expect(pickCorner({ ne: 0, nw: 0, se: 0, sw: 0 })).toBe("ne");
    expect(pickCorner({ ne: 40, nw: 3, se: 9, sw: 0 })).toBe("sw");
    expect(pickCorner({ ne: 40, nw: 3, se: 9, sw: 2 }, "nw")).toBe("nw");
    expect(pickCorner({ ne: 40, nw: 30, se: 9, sw: 0 }, "nw")).toBe("sw");
  });
});

describe("drawnPoints", () => {
  it("fills in a sparse line that crosses a corner between its samples", () => {
    // Two samples only, from bottom left to top right: the line still crosses
    // the top-right corner patch, even though neither end is inside it.
    const pts = drawnPoints(fakePlot([[0, 90]], [0, 90]));
    const c = cornerCounts(pts, 400, 300, 150, 100);
    expect(c.ne).toBeGreaterThan(0);
    expect(c.nw).toBe(0);
  });

  it("skips hidden series and gaps", () => {
    const pts = drawnPoints(fakePlot([[50, null, 50], [99, 99, 99]], [0, 50, 100], [true, false]));
    expect(pts.every(([, y]) => y === 150)).toBe(true);
  });
});

describe("placeLegend", () => {
  function stageWith(cls: string, w: number, h: number): HTMLElement {
    const stage = document.createElement("div");
    const box = document.createElement("div");
    box.className = `qzk-legend ${cls}`;
    Object.defineProperty(box, "offsetWidth", { value: w });
    Object.defineProperty(box, "offsetHeight", { value: h });
    stage.appendChild(box);
    return stage;
  }

  it("moves an auto legend off profiles that start in the top right", () => {
    // SIMS-like: every profile starts high at the left... and the right.
    const xs = Array.from({ length: 101 }, (_, i) => i);
    const stage = stageWith("auto", 120, 60);
    placeLegend(fakePlot([xs.map(() => 95), xs.map((x) => (x < 50 ? 90 : 5))], xs), stage);
    expect(stage.dataset.lc).toBe("sw");
  });

  // Figures audit #12: the corner stayed where the FIRST draw put it, over
  // data drawn later. Sticky through a pan (same data), re-resolved for new data.
  it("keeps its corner through a pan but re-resolves it when the data changes", () => {
    const xs = Array.from({ length: 101 }, (_, i) => i);
    const stage = stageWith("auto", 120, 60);
    const flatLow = xs.map(() => 5); // data along the bottom: both top corners clear
    placeLegend(fakePlot([flatLow], xs), stage);
    expect(stage.dataset.lc).toBe("ne"); // the tie goes to top right
    // New data puts two points under the top-right box. That is within the
    // sticky allowance (2 <= 0 * 1.25 + 2), so before the fix the legend
    // stayed on them; now new data re-resolves to the clear top left.
    const blip = xs.map((x) => (x === 95 || x === 96 ? 95 : null));
    const withBlip = fakePlot([flatLow, blip], xs);
    placeLegend(withBlip, stage);
    expect(stage.dataset.lc).toBe("nw");
    expect(stage.dataset.lcFresh).toBe("nw");
    // A redraw of the SAME data (a pan) keeps whatever corner it holds.
    stage.dataset.lc = "ne";
    placeLegend(withBlip, stage);
    expect(stage.dataset.lc).toBe("ne");
    expect(stage.dataset.lcFresh).toBe("nw"); // what an export resolves "auto" to
  });

  it("publishes an outside column's width for the stage CSS", () => {
    const stage = stageWith("out", 180, 500);
    placeLegend(fakePlot([[1, 2]], [0, 1]), stage);
    expect(stage.style.getPropertyValue("--qz-out-w")).toBe("180px");
    expect(stage.dataset.lc).toBeUndefined();
  });

  it("flags a frame too narrow for the legend's reorder buttons", () => {
    const stage = stageWith("auto", 120, 60);
    const plot = fakePlot([[1, 2]], [0, 1]);
    const narrow = { ...plot, over: { getBoundingClientRect: () => ({ width: NARROW_FRAME - 1, height: 300 }) } };
    placeLegend(narrow as uPlot, stage);
    expect(stage.hasAttribute("data-narrow-frame")).toBe(true);
    placeLegend(plot, stage);
    expect(stage.hasAttribute("data-narrow-frame")).toBe(false);
  });

  it("flags a tiny frame, where shell.css draws the compact legend", () => {
    const stage = stageWith("auto", 120, 60);
    const plot = fakePlot([[1, 2]], [0, 1]);
    const tiny = { ...plot, over: { getBoundingClientRect: () => ({ width: TINY_FRAME - 1, height: 300 }) } };
    placeLegend(tiny as uPlot, stage);
    expect(stage.hasAttribute("data-tiny-frame")).toBe(true);
    placeLegend(plot, stage);
    expect(stage.hasAttribute("data-tiny-frame")).toBe(false);
  });

  // Chrome audit round 4: the readout sat at the STAGE's bottom right, i.e. on
  // the x-axis title in a narrow window. It now takes a frame corner: the
  // emptiest one that is not the legend's.
  it("puts the tool readout in the emptiest frame corner the legend does not hold", () => {
    const xs = Array.from({ length: 21 }, (_, i) => 90 + i / 2); // a tail of points in the bottom right
    const stage = stageWith("auto", 120, 60);
    placeLegend(fakePlot([xs.map(() => 2)], xs), stage);
    expect(stage.dataset.lc).toBe("ne");
    expect(stage.dataset.rc).toBe("sw");
  });

  it("keeps the readout off a legend that spans the frame's width", () => {
    const stage = stageWith("auto", 380, 60); // a 400px frame: no room beside it
    const xs = Array.from({ length: 101 }, (_, i) => i);
    placeLegend(fakePlot([xs.map(() => 2)], xs), stage); // data all along the bottom
    expect(stage.dataset.lc).toBe("ne");
    expect(stage.dataset.rc?.[0]).toBe("s");
  });

  it("places the readout with no legend at all", () => {
    const stage = document.createElement("div");
    placeLegend(fakePlot([[50, 50]], [0, 1]), stage);
    expect(stage.dataset.rc).toBe("se");
  });
});

describe("pickReadoutCorner", () => {
  const empty = { ne: 0, nw: 0, se: 0, sw: 0 };
  it("prefers the bottom right, never takes the legend's corner, and avoids data", () => {
    expect(pickReadoutCorner(empty)).toBe("se");
    expect(pickReadoutCorner(empty, ["se"])).toBe("sw");
    expect(pickReadoutCorner({ ne: 0, nw: 9, se: 30, sw: 12 }, ["ne"])).toBe("nw");
    expect(pickReadoutCorner(empty, ["ne", "nw", "se", "sw"])).toBe("se");
    expect(pickReadoutCorner(empty, ["se", "sw", "ne", "nw"])).toBe("sw");
  });

  function stageWith(cls: string, w: number, h: number): HTMLElement {
    const stage = document.createElement("div");
    const box = document.createElement("div");
    box.className = `qzk-legend ${cls}`;
    Object.defineProperty(box, "offsetWidth", { value: w });
    Object.defineProperty(box, "offsetHeight", { value: h });
    stage.appendChild(box);
    return stage;
  }

  // Acceptance 5 C4: the gadget chip sat bottom-centre under a bottom legend, its "→ Report" clipped.
  it("moves the bottom result chips to the corner the bottom legend does not hold", () => {
    const xs = Array.from({ length: 101 }, (_, i) => i);
    const stage = stageWith("se", 120, 60);
    placeLegend(fakePlot([xs.map(() => 95)], xs), stage);
    expect(stage.dataset.chip).toBe("w");
    expect(Number.parseFloat(stage.style.getPropertyValue("--qz-chip-room"))).toBeLessThan(400 - 120);
    const west = stageWith("sw", 120, 60);
    placeLegend(fakePlot([xs.map(() => 95)], xs), west);
    expect(west.dataset.chip).toBe("e");
  });

  it("leaves the chips bottom-centre when the legend is at the top (and clears a stale dodge)", () => {
    const xs = Array.from({ length: 101 }, (_, i) => i);
    const stage = stageWith("ne", 120, 60);
    stage.dataset.chip = "w";
    placeLegend(fakePlot([xs.map(() => 5)], xs), stage);
    expect(stage.dataset.chip).toBeUndefined();
    expect(stage.style.getPropertyValue("--qz-chip-room")).toBe("");
  });
});

// Acceptance 6 C1: the row-window chip sat bottom-left over the data and the x axis.
describe("row-window chip corner (data-wc)", () => {
  const empty = { ne: 0, nw: 0, se: 0, sw: 0 };
  const stageWith = (cls: string, w: number, h: number): HTMLElement => {
    const stage = document.createElement("div");
    const box = document.createElement("div");
    box.className = `qzk-legend ${cls}`;
    Object.defineProperty(box, "offsetWidth", { value: w });
    Object.defineProperty(box, "offsetHeight", { value: h });
    stage.appendChild(box);
    return stage;
  };
  it("takes a top corner that is not the legend's, avoiding data", () => {
    expect(pickChipCorner(empty, [])).toBe("nw");
    expect(pickChipCorner(empty, ["nw"])).toBe("ne");
    expect(pickChipCorner(empty, ["nw", "ne"])).toBe("sw");
    expect(pickChipCorner({ ...empty, nw: 40 }, [])).toBe("ne");
    expect(pickChipCorner(empty, ["nw", "ne", "sw", "se"])).toBe("nw");
  });

  it("placeLegend writes it clear of the legend, and the readout then avoids it", () => {
    const xs = Array.from({ length: 101 }, (_, i) => i);
    const stage = stageWith("nw", 120, 60);
    placeLegend(fakePlot([xs.map(() => 2)], xs), stage); // data all along the bottom
    expect(stage.dataset.wc).toBe("ne");
    expect(stage.dataset.rc).not.toBe("ne");
    expect(stage.dataset.rc).not.toBe("nw");
    const bare = document.createElement("div");
    placeLegend(fakePlot([xs.map(() => 2)], xs), bare);
    expect(bare.dataset.wc).toBe("nw");
  });
});

describe("chipDodge", () => {
  it("only dodges a bottom legend, and keeps a readable width", () => {
    expect(chipDodge("ne", 100, 800)).toBeNull();
    expect(chipDodge(undefined, 100, 800)).toBeNull();
    expect(chipDodge("se", 100, 800)).toEqual({ side: "w", room: 684 });
    expect(chipDodge("sw", 700, 800)?.room).toBe(160);
  });
});
