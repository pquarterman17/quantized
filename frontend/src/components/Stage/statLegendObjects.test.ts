// A page's colour legend keeps clear of the plot's notes and shapes: they ride the draw (`PageMarks.objects`), so the layout, the painter and the
// export request (`pageMarksWire`) all read one decision. A note whose level is hidden is not an obstacle; an object that was never pinned
// (an Origin page's own) is.
import { describe, expect, it } from "vitest";

import type { Annotation, Shape } from "../../lib/types";
import { legendPlace, pageMarksWire } from "./statPageMarks";
import { withLegendObjects } from "./statLegendObjects";
import type { StatDrawData } from "./statRender";

const box = (label: string) => ({ label, q1: 4, median: 5, q3: 6, iqr: 2, whislo: 3, whishi: 7, mean: 5, n: 9, fliers: [] });
const slot = (key: string, i: number) => ({ key, label: key, group: i, n: 9, nonFinite: 0, excluded: 0, absent: false });
const DOMAIN: [number, number] = [0, 12];
const draw = (): StatDrawData => ({
  mode: "box", boxes: [box("a"), box("b")], valueLabel: "v", groupLabel: "g",
  slots: [slot("ch:0", 0), slot("ch:1", 1)],
  pageMarks: { legend: [{ label: "Control", level: 0 }, { label: "Treated", level: 1 }], stars: [], brackets: [], note: null, legendAt: null, slots: 2 },
  view: { y: DOMAIN },
} as unknown as StatDrawData);
const note = (x: number, y: number, pin?: string, text = "a longer remark"): Annotation => ({ id: "n", x, y, text, corner: true, ...(pin ? { look: { pin } } : {}) } as Annotation);
const rect = (x1: number, y1: number, x2: number, y2: number, pin?: string): Shape => ({ id: "s", kind: "rect", x1, y1, x2, y2, ...(pin ? { look: { pin } } : {}) } as Shape);
const where = (d: StatDrawData | null) => legendPlace(d as never, DOMAIN).loc;

describe("the colour legend's place with notes and shapes", () => {
  it("is unchanged with nothing on the plot (the same object)", () => {
    const d = draw();
    expect(withLegendObjects(d, [], [])).toBe(d);
    expect(where(d)).toBe("upper left");
  });

  it("leaves the upper left when a note stands there", () => {
    const d = withLegendObjects(draw(), [note(0.6, 11, "1|ch:0")], []);
    expect(where(d)).not.toBe("upper left");
    expect(pageMarksWire(d as never, DOMAIN).legend_loc).toBe(where(d)); // the export asks for the place the screen drew
  });

  it("leaves it for a shape over the corner, too", () => {
    expect(where(withLegendObjects(draw(), [], [rect(0.5, 8, 1.2, 12, "1|ch:0")]))).not.toBe("upper left");
  });

  it("ignores an object whose level is not on the axis", () => {
    expect(where(withLegendObjects(draw(), [note(0.6, 11, "1|ch:9")], []))).toBe("upper left");
  });

  it("counts the page's own objects before they are pinned, never a stranger's", () => {
    expect(where(withLegendObjects(draw(), [{ ...note(0.6, 11), id: "figann-1" }], []))).not.toBe("upper left");
    expect(where(withLegendObjects(draw(), [note(0.6, 11)], []))).toBe("upper left");
  });
});
