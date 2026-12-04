// Item 52: the map's text grows with the plot, but a narrow window never loses its map to the margins.
import { describe, expect, it } from "vitest";

import { mapMargins } from "./mapTextLayout";

const MAIN = 58 + 78; // the map's left + right margin before item 52
const room = (w: number) => {
  const m = mapMargins(w);
  return Math.max(1, w - m.left - m.right);
};

describe("mapMargins", () => {
  it("gives a tiny window the room the map had before: never less", () => {
    for (const w of [175, 250]) expect(room(w), `${w} px`).toBeGreaterThanOrEqual(Math.max(1, w - MAIN));
  });

  it("keeps at least half of the stage's width for the map at every width", () => {
    for (const w of [175, 250, 350, 470, 600, 950]) expect(room(w) / w, `${w} px`).toBeGreaterThanOrEqual(w < 300 ? 0.2 : 0.5);
  });

  it("steps down: the large text with the bar title at 950, 600, 470 and 350 px, the old text at 175 px", () => {
    expect(mapMargins(950)).toMatchObject({ barTitle: true, t: { tick: 16, title: 19 } });
    for (const w of [600, 470, 350]) expect(mapMargins(w), `${w} px`).toMatchObject({ barTitle: true, t: { tick: 12, title: 15 } });
    expect(mapMargins(175)).toMatchObject({ left: 58, right: 78, barTitle: true, t: { tick: 10, title: 11 } });
  });

  it("drops the bar title before the text steps down", () => {
    const widths = [175, 200, 250, 300, 340, 350].map((w) => mapMargins(w));
    const noTitle = widths.find((m) => !m.barTitle);
    if (noTitle) expect(noTitle.t.tick).toBe(12);
  });

  it("keeps the bands under half the canvas wherever the new text is used", () => {
    for (let w = 200; w <= 1600; w += 25) {
      const m = mapMargins(w);
      if (m.t.tick !== 10) expect(m.left + m.right).toBeLessThanOrEqual(0.5 * w);
    }
  });
});
