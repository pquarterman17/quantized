import { describe, expect, it } from "vitest";

import { centerCounts, pickCenter } from "./legendCenterPlace";

describe("legend edge-centre spots", () => {
  // A 600x400 frame, a 200x100 legend box: the bottom centre is x 200..400, y 300..400.
  it("counts only the points under the box at the top or bottom centre", () => {
    const pts: [number, number][] = [[300, 350], [300, 50], [100, 350], [300, 200], [450, 380]];
    expect(centerCounts(pts, 600, 400, 200, 100)).toEqual({ nc: 1, sc: 1, er: 0, el: 0 });
  });
  it("uses a centre only when it holds under half the corner's points", () => {
    expect(pickCenter({ nc: 5, sc: 0, er: 9, el: 9 }, 4)).toBe("sc");
    expect(pickCenter({ nc: 0, sc: 3, er: 9, el: 9 }, 4)).toBe("nc");
    expect(pickCenter({ nc: 2, sc: 2, er: 9, el: 9 }, 4)).toBeNull();
  });
  it("takes the middle of the right or left edge when it is the emptiest", () => {
    // 600x400 frame, 200x100 box: the right middle is x 400..600, y 150..250.
    expect(centerCounts([[500, 200], [100, 200], [500, 50]], 600, 400, 200, 100)).toEqual({ nc: 0, sc: 0, er: 1, el: 1 });
    expect(pickCenter({ nc: 8, sc: 8, er: 0, el: 5 }, 6)).toBe("er");
    expect(pickCenter({ nc: 8, sc: 8, er: 5, el: 0 }, 6)).toBe("el");
  });
  it("never moves the legend for a couple of points, nor from an empty corner", () => {
    expect(pickCenter({ nc: 0, sc: 0, er: 0, el: 0 }, 2)).toBeNull();
    expect(pickCenter({ nc: 0, sc: 0, er: 0, el: 0 }, 0)).toBeNull();
  });
});
