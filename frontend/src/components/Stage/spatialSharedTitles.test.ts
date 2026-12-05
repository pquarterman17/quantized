// The shared Y titles on the stage: which panels give theirs up, and the one text drawn over the group.
import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "../../lib/multipanel";
import { decideSharedTitles, drawSharedTitles } from "./spatialSharedTitles";

const panels = (n: number) => Array.from({ length: n }, () => ({}) as SpatialPanel);
const rects = (n: number) => Array.from({ length: n }, (_, i) => ({ left: 100, top: i * 50, width: 400, height: 50 }));

describe("shared Y titles of a stack", () => {
  it("a long title in a stack of short panels is taken over by its neighbours", () => {
    const info = Array.from({ length: 4 }, () => ({ yTitlePx: 13 }));
    const got = decideSharedTitles(panels(4), rects(4), info, ["", "Spin asymmetry", "", ""]);
    expect(got).toHaveLength(1);
    expect(got[0].drop).toEqual([1]);
    expect(got[0].members.length).toBeGreaterThan(1);
  });
  it("draws one rotated text with the whole title as its tooltip, replacing the last", () => {
    const layer = document.createElement("div");
    const t = { owner: 1, members: [0, 1, 2], drop: [1], text: "Spin as…", label: "Spin asymmetry", scale: 0.7 };
    const frames = rects(3);
    drawSharedTitles(layer, [t], frames, [30, 30, 30], [13, 13, 13], "#333");
    drawSharedTitles(layer, [t], frames, [30, 30, 30], [13, 13, 13], "#333");
    const els = layer.querySelectorAll(".qz-shared-titles > div");
    expect(els).toHaveLength(1);
    expect(els[0].textContent).toBe("Spin as…");
    expect((els[0] as HTMLElement).title).toBe("Spin asymmetry");
    expect((els[0] as HTMLElement).style.top).toBe("75px"); // the middle of the three frames
    drawSharedTitles(layer, [], frames, [], [], "#333");
    expect(layer.querySelector(".qz-shared-titles")).toBeNull();
  });
});
