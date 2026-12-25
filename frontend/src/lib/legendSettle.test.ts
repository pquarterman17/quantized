// A legend put somewhere by hand, on screen: whole on the stage, off the plot's texts, and nothing written when nothing is wrong.
import { afterEach, describe, expect, it, vi } from "vitest";

import { legendEl, rect, said, standIn } from "./legendDom.testkit";
import { askHand, dropSpot, settlePlaced } from "./legendSettle";
import { drawn } from "./pageLabelNumbers";

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

/** A stage 500 x 360, its frame 400 x 300 at (60, 20), a row of numbers under it at y 325-337, and a legend placed by hand. */
function stage(place: number[], rows: number, at: (w: number, h: number) => [number, number], style = "") {
  const el = document.createElement("div");
  el.className = "qzk-stage";
  el.setAttribute("style", "--qz-frame-left: 60px; --qz-frame-top: 20px; --qz-frame-width: 400px; --qz-frame-height: 300px");
  el.innerHTML = `<div class="u-over"></div><canvas></canvas>`;
  const box = legendEl(rows, 1, `--lg-k: ${place.join()}; ${style}`);
  el.appendChild(box);
  document.body.appendChild(el);
  el.getBoundingClientRect = () => rect(0, 0, 500, 360);
  const canvas = el.querySelector("canvas")!;
  canvas.getBoundingClientRect = () => rect(0, 0, 500, 360);
  drawn.set(canvas, [60, 160, 260, 360, 460].map((x) => ({ left: x - 10, top: 325, width: 20, height: 12 })));
  standIn(box, el, rows, 1, 100, 20, at);
  return { el, box };
}

describe("settlePlaced", () => {
  it("writes nothing for a box that is right where it is", async () => {
    const { el } = stage([0.1, 0.1, 0, 0], 3, () => [100, 50]);
    const seen: MutationRecord[] = [];
    const mo = new MutationObserver((l) => seen.push(...l));
    mo.observe(el, { attributes: true, subtree: true });
    settlePlaced(el);
    settlePlaced(el);
    await Promise.resolve();
    expect(seen).toEqual([]);
  });

  it("lays a long list out in columns, whole in the frame it stood in", () => {
    const { el, box } = stage([0.1, 0.1, 0, 0], 25, () => [100, 50]);
    settlePlaced(el);
    const b = box.getBoundingClientRect();
    expect(said(el).columns).toBe(2);
    expect([b.left >= 60, b.top >= 20, b.right <= 460, b.bottom <= 320]).toEqual([true, true, true, true]);
    expect(el.hasAttribute("data-lg-fit")).toBe(true);
  });

  it("moves a box off the numbers under the frame, onto no other", () => {
    const { el, box } = stage([0.2, 1.01, 0, 0], 1, () => [140, 322]);
    settlePlaced(el);
    const b = box.getBoundingClientRect();
    expect(b.bottom <= 325 || b.top >= 337).toBe(true);
    expect(b.bottom).toBeLessThanOrEqual(360);
  });

  // one beside the plot used to take any free spot of the stage, the far side of the plot included
  it("keeps to the side it was put on, over the marks when that margin is too small", () => {
    const { el, box } = stage([0.2, 1.01, 0, 0], 10, () => [140, 322]);
    settlePlaced(el);
    const b = box.getBoundingClientRect();
    expect(b.bottom).toBeGreaterThan(310); // still at the bottom
    expect(b.bottom).toBeLessThanOrEqual(325);
    expect(said(el).scale).toBe(1);
  });

  it("keeps a size the user set, and only brings the box back", () => {
    const { el, box } = stage([0.9, 0.1, 0, 0], 25, () => [420, 50], "width: 100px; height: 80px");
    vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => rect(420 + said(el).dx, 50 + said(el).dy, 100, 80));
    settlePlaced(el);
    expect(said(el)).toMatchObject({ columns: 1, scale: 1 });
    expect(box.getBoundingClientRect().right).toBeLessThanOrEqual(500);
  });

  it("leaves nothing said once the legend is automatic again", () => {
    const { el, box } = stage([0.1, 0.1, 0, 0], 25, () => [100, 50]);
    settlePlaced(el);
    box.className = "qzk-legend auto";
    settlePlaced(el);
    expect(el.hasAttribute("data-lg-fit") || el.hasAttribute("data-lg-n")).toBe(false);
    expect(el.style.getPropertyValue("--qz-lg-n")).toBe("");
  });
});

describe("askHand", () => {
  it("answers for a box still held, and leaves the stage as it was", () => {
    const { el, box } = stage([0.1, 0.1, 0, 0], 25, () => [100, 50]);
    settlePlaced(el);
    const all = () => [el.getAttribute("style"), ...el.getAttributeNames().sort()].join("|"), before = all();
    const at = askHand(box, () => [140, 330]); // over the numbers under the frame
    expect(at.fit.y + at.height <= 325 || at.fit.y >= 337).toBe(true);
    expect(all()).toBe(before);
  });

  // review five, finding 5: a slip of 9 px near the right edge moved a wide box 104 px
  it("wraps at the width it was picked up with where that keeps it under the pointer", () => {
    const { el, box } = stage([0.1, 0.1, 0, 0], 3, () => [100, 50]);
    const wide = () => (el.style.getPropertyValue("--qz-lg-w") === "120px" ? 120 : 200);
    vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => rect(370, 50, wide(), 60));
    expect(askHand(box, () => [370, 50], 120)).toMatchObject({ wide: 120, width: 120, fit: { x: 370, y: 50 } });
    expect(askHand(box, () => [200, 50], 120).wide).toBeUndefined(); // room for its rows: as wide as they are
    const room = (cutAt: number) => vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => rect(350, 50, el.style.getPropertyValue("--qz-lg-w") === `${cutAt}px` ? cutAt : 200, 60));
    room(150); // at 120 px a name would be cut: what is free right of it
    expect(askHand(box, () => [350, 50], 120)).toMatchObject({ wide: 150, width: 150, fit: { x: 350, y: 50 } });
    expect(el.style.getPropertyValue("--qz-lg-w")).toBe("");
  });
});

describe("dropSpot", () => {
  it("brings a box let go past the stage back, and off the numbers", () => {
    const { el } = stage([0, 0, 0, 0], 1, () => [0, 0]);
    expect(dropSpot(el, 470, 100, 100, 20)).toEqual({ left: 400, top: 100 });
    const at = dropSpot(el, 100, 320, 100, 20);
    expect(at.top + 20 <= 325 || at.top >= 337).toBe(true);
  });
});
