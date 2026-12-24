import { afterEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { seatAbove } from "./legendAbove";
import { fitPanelLegend, reserveAbove, withAboveLegends } from "./legendAboveRoom";

const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

/** A stage 400 x 300 whose legend is `wide(columns)` px wide (jsdom lays nothing out). */
function stage(wide: (n: number) => number, columns = 4) {
  const el = document.createElement("div");
  el.className = "qzk-stage";
  el.innerHTML = `<div class="qzk-legend" style="--lg-a: 0"><div class="qzk-legend-grid" style="--lg-n: ${columns}"></div></div>`;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this === el) return rect(0, 0, 400, 300);
    return rect(0, 0, wide(Number(el.style.getPropertyValue("--qz-lg-n") || columns)), 20);
  });
  document.body.appendChild(el);
  return { el, box: el.firstElementChild as HTMLElement };
}
const plot = { over: { offsetTop: 14 } } as unknown as uPlot;

describe("a single plot's legend above its frame", () => {
  afterEach(() => vi.restoreAllMocks());

  // a legend drawn anew with no redraw of the plot (the popup gives it its first look) is seated, never a detached box
  it("seats a box that replaces the first", async () => {
    const { el, box } = stage(() => 200);
    seatAbove(plot, el);
    el.style.removeProperty("--qz-out-h");
    const next = box.cloneNode(true);
    box.remove();
    el.appendChild(next);
    await Promise.resolve();
    expect(el.style.getPropertyValue("--qz-out-h")).not.toBe("");
    expect(el.hasAttribute("data-lg-in")).toBe(false);
  });

  // findings 3 and 13: nothing is written on the box, so a box the user moved keeps nothing of the lift
  it("writes its lift on the stage, never on the box", () => {
    const { el, box } = stage(() => 200);
    seatAbove(plot, el);
    expect(el.style.getPropertyValue("--qz-lg-lift")).toBe("14px");
    expect(box.getAttribute("style")).toBe("--lg-a: 0");
    expect(el.style.getPropertyValue("--qz-lg-n")).toBe("");
  });

  it("takes fewer columns when the row is too wide, and goes inside when nothing fits", () => {
    const narrow = stage((n) => n * 180);
    seatAbove(plot, narrow.el);
    expect(narrow.el.style.getPropertyValue("--qz-lg-n")).toBe("2");
    expect(narrow.el.hasAttribute("data-lg-in")).toBe(false);
    vi.restoreAllMocks();
    const none = stage(() => 900);
    seatAbove(plot, none.el);
    expect(none.el.hasAttribute("data-lg-in")).toBe(true);
  });
});

describe("a page panel's legend above its frame", () => {
  afterEach(() => vi.restoreAllMocks());

  // finding 15
  it("is given room over its panel's top band", () => {
    const div = document.createElement("div");
    reserveAbove(div, { legendFrameXY: [0.5, -1], legendColumns: 2, legendTitle: undefined }, [{ label: "a" }, { label: "b" }, { label: "c" }], 10, 500);
    expect(Number(div.dataset.lgAbove)).toBeGreaterThan(20);
    const out = [{ l: 1, t: 5, r: 1, b: 1 }];
    expect(withAboveLegends(out, [div])[0]!.t).toBe(5 + Number(div.dataset.lgAbove));
    expect(withAboveLegends(out, [document.createElement("div")])).toBe(out);
  });

  it("goes inside rather than onto the panel above", () => {
    const host = document.createElement("div");
    host.innerHTML = `<div class="qzk-spatial-panel"></div><div class="qzk-spatial-panel"><div class="qzk-legend" style="--lg-a: 0"></div></div>`;
    const el = host.querySelector<HTMLElement>(".qzk-legend")!;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this === host) return rect(0, 0, 0, 400); // 0 wide, as the live panels' host can be
      if (this === document.body) return rect(0, 0, 400, 400);
      if (this === el) return rect(10, 190, 100, 20);
      return this.nextElementSibling ? rect(0, 0, 400, 200) : rect(0, 210, 400, 190);
    });
    document.body.appendChild(host);
    fitPanelLegend(el, 1, true);
    expect(el.hasAttribute("data-lg-in")).toBe(true);
    host.firstElementChild!.remove(); // no panel above: it stands above, whatever the host's own width
    fitPanelLegend(el, 1, true);
    expect(el.hasAttribute("data-lg-in")).toBe(false);
  });
});
