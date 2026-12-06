import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { cornerCounts, notePoints, pickCorner } from "./legendAutoPlace";
import { noteBoxes } from "./uplotAnnotations";

const plot = (): uPlot =>
  ({ bbox: { left: 10, top: 10, width: 200, height: 160 }, over: { getBoundingClientRect: () => ({ width: 200, height: 160 }) } }) as unknown as uPlot;

describe("the auto legend keeps clear of the notes", () => {
  it("counts a note as occupied, so the legend leaves the corner it sits in", () => {
    const u = plot();
    // a note along the top of the frame, as wide as most of it: both top corners hold it
    noteBoxes.set(u, [{ left: 12, top: 12, width: 150, height: 30 }]);
    const counts = cornerCounts(notePoints(u), 200, 160, 70, 60);
    expect(counts.nw).toBeGreaterThan(0);
    expect(counts.ne).toBeGreaterThan(0);
    expect(counts.se).toBe(0);
    expect(["se", "sw"]).toContain(pickCorner(counts));
  });

  it("adds nothing when the plot draws no notes", () => {
    expect(notePoints(plot())).toEqual([]);
  });
});
