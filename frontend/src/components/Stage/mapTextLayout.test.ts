// Item 52: the map's text grows with the plot, but a narrow window never loses its map to the margins.
import { describe, expect, it } from "vitest";

import { mapMargins } from "./mapTextLayout";

const MAIN = 58 + 78; // the map's left + right margin before item 52
const room = (w: number) => {
  const m = mapMargins(w);
  return Math.max(1, w - m.left - m.right);
};

describe("mapMargins", () => {
  it("leaves a narrow window the room the map had before: never less", () => {
    for (const w of [175, 250, 350, 420]) expect(room(w), `${w} px`).toBeGreaterThanOrEqual(Math.max(1, w - MAIN));
  });

  it("costs a wide window under a tenth of its map for the larger text", () => {
    for (const w of [600, 950]) expect(room(w) / (w - MAIN), `${w} px`).toBeGreaterThan(0.9);
  });

  it("steps down: whole at 950 px, no bar title, then the old 10 px text and margins", () => {
    expect(mapMargins(950)).toMatchObject({ barTitle: true, t: { tick: 16, title: 19 } });
    const mid = mapMargins(500);
    expect(mid.barTitle).toBe(false);
    expect(mid.t.tick).toBe(12);
    expect(mapMargins(250)).toMatchObject({ left: 58, right: 78, barTitle: true, t: { tick: 10, title: 11 } });
  });

  it("keeps the bands under a third of the canvas wherever the new text is used", () => {
    for (let w = 300; w <= 1600; w += 25) {
      const m = mapMargins(w);
      if (m.t.tick !== 10) expect(m.left + m.right).toBeLessThanOrEqual(0.3 * w);
    }
  });
});
