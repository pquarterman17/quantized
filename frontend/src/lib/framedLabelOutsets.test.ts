import { describe, expect, it } from "vitest";

import { labelOutsets } from "./framedLabelOutsets";

const frame = { left: 100, top: 100, width: 300, height: 200 };
const zero = [{ l: 0, t: 0, r: 0, b: 0 }];

describe("the room a page label needs around the frames", () => {
  it("opens the top margin for a label that stands over the frame because it sat on its edge", () => {
    const [o] = labelOutsets([{ pageLabels: [{ text: "(a)", u: -0.03, v: 0.04, figureId: "f", index: 0 }] }], [frame], zero);
    expect(o!.t).toBeGreaterThanOrEqual(16 * 1.5); // its height and gap above the frame's top edge
    expect(o!.l).toBeGreaterThan(0);
  });

  it("asks nothing more for a label wholly above the frame, as before", () => {
    const [o] = labelOutsets([{ pageLabels: [{ text: "(a)", u: -0.12, v: -0.3, figureId: "f", index: 0 }] }], [frame], zero);
    expect(o!.t).toBe(Math.ceil(0.3 * 200 + 2));
  });

  it("leaves a label inside the frame alone", () => {
    const out = zero;
    expect(labelOutsets([{ pageLabels: [{ text: "(a)", u: 0.1, v: 0.1, figureId: "f", index: 0 }] }], [frame], out)).toBe(out);
  });
});
