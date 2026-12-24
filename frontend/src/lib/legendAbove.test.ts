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
const plot = { over: { offsetTop: 14, getBoundingClientRect: () => rect(0, 0, 400, 280) } } as unknown as uPlot;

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

describe("a fitted column count and a legend gone inside", () => {
  afterEach(() => vi.restoreAllMocks());

  // round three, finding 4: the fitted count held the box's size, so a lower stated count was never seen
  it("is seated again when the stated columns change under an unchanged box", async () => {
    const { el, box } = stage((n) => n * 130, 6);
    const stated = () => Number(box.querySelector<HTMLElement>(".qzk-legend-grid")!.style.getPropertyValue("--lg-n"));
    vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => rect(0, 0, Number(el.style.getPropertyValue("--qz-lg-n") || stated()) * 130, 20));
    seatAbove(plot, el);
    expect(el.style.getPropertyValue("--qz-lg-n")).toBe("3");
    box.querySelector<HTMLElement>(".qzk-legend-grid")!.style.setProperty("--lg-n", "2");
    await Promise.resolve();
    expect(el.style.getPropertyValue("--qz-lg-n")).toBe("");
  });

  // a low window: 30 % of the stage was allowed while the frame under it had no height left
  it("goes inside when the row would take most of the frame", () => {
    const low = stage(() => 200);
    const squeezed = { ...plot, root: { getBoundingClientRect: () => rect(0, 0, 400, 260) }, over: { offsetTop: 14, getBoundingClientRect: () => rect(0, 0, 360, 20) } } as unknown as uPlot;
    seatAbove(squeezed, low.el); // 300 of stage, 8 of tools, 240 of titles and numbers: 52 of frame for a 20 px row
    expect(low.el.hasAttribute("data-lg-in")).toBe(false);
    const lower = stage(() => 200);
    seatAbove({ ...squeezed, root: { getBoundingClientRect: () => rect(0, 0, 400, 280) } } as unknown as uPlot, lower.el);
    expect(lower.el.hasAttribute("data-lg-in")).toBe(true);
  });

  // finding 5: inside the frame it takes the export's ladder, never the full count wider than the frame
  it("takes the columns its frame holds, and wraps names when none does", () => {
    const tall = stage((n) => n * 180, 4);
    vi.spyOn(plot.over, "getBoundingClientRect").mockReturnValue(rect(0, 0, 400, 100));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this === tall.el) return rect(0, 0, 400, 40); // no height above: inside
      return rect(0, 0, Number(tall.el.style.getPropertyValue("--qz-lg-n") || 4) * 180, 60);
    });
    seatAbove(plot, tall.el);
    expect(tall.el.hasAttribute("data-lg-in")).toBe(true);
    expect(tall.el.style.getPropertyValue("--qz-lg-n")).toBe("2");
    expect(tall.el.hasAttribute("data-lg-wrap")).toBe(false);
    vi.restoreAllMocks();
    const wide = stage(() => 900);
    seatAbove(plot, wide.el);
    expect(wide.el.style.getPropertyValue("--qz-lg-n")).toBe("1");
    expect(wide.el.hasAttribute("data-lg-wrap")).toBe(true);
  });

  it("does the same for a page panel's legend", () => {
    const host = document.createElement("div");
    host.innerHTML = `<div class="qzk-spatial-panel"><div class="u-over"></div></div><div class="qzk-spatial-panel"><div class="u-over"></div><div class="qzk-legend" style="--lg-a: 0"><div class="qzk-legend-grid" style="--lg-n: 4"><div class="it" data-display="0"></div><div class="it" data-display="1"></div><div class="it" data-display="2"></div><div class="it" data-display="3"></div></div></div></div>`;
    const el = host.querySelector<HTMLElement>(".qzk-legend")!;
    const grid = el.querySelector<HTMLElement>(".qzk-legend-grid")!;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this === el) return rect(10, 190, Number(grid.style.getPropertyValue("--lg-n")) * 120, 20);
      if (this.className === "u-over") return rect(0, 210, 300, 150);
      return this.querySelector(".qzk-legend") ? rect(0, 210, 300, 190) : rect(0, 0, 300, 200);
    });
    document.body.appendChild(host);
    fitPanelLegend(el, 4, true);
    expect(el.hasAttribute("data-lg-in")).toBe(true);
    expect(grid.style.getPropertyValue("--lg-n")).toBe("2");
    host.remove();
  });
});

describe("a page panel's legend above its frame", () => {
  afterEach(() => vi.restoreAllMocks());

  // finding 15
  it("is given room over its panel's top band", () => {
    const div = document.createElement("div");
    reserveAbove(div, { legendFrameXY: [0.5, -1], legendColumns: 2, legendTitle: undefined }, [{ label: "a" }, { label: "b" }, { label: "c" }], 10, { width: 500, height: 400 });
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

describe("a page panel's legend keeps to its share and off other legends", () => {
  afterEach(() => vi.restoreAllMocks());

  // round four, finding 7: the room was reserved whatever its height, so a long legend squeezed the plot
  it("is given no room past 30 % of its panel's height", () => {
    const div = document.createElement("div");
    const rows = Array.from({ length: 12 }, (_, i) => ({ label: `n${i}` }));
    const spec = { legendFrameXY: [0, -1] as [number, number], legendColumns: 1, legendTitle: undefined };
    reserveAbove(div, spec, rows.slice(0, 4), 12, { width: 400, height: 300 });
    expect(div.dataset.lgAbove).toBeDefined();
    reserveAbove(div, spec, rows, 12, { width: 400, height: 300 });
    expect(div.dataset.lgAbove).toBeUndefined();
  });

  /** Two panels side by side, a legend in each; `own(n)` is the first one's box in `n` columns. */
  function pair(own: (n: number) => DOMRect) {
    const host = document.createElement("div");
    const legend = `<div class="qzk-legend qzk-spatial-legend" style="--lg-a: 0"><div class="qzk-legend-grid" style="--lg-n: 3"><div class="it" data-display="0"></div><div class="it" data-display="1"></div><div class="it" data-display="2"></div></div></div>`;
    host.innerHTML = `<div class="qzk-spatial-panel">${legend}</div><div class="qzk-spatial-panel">${legend}</div>`;
    const [a, b] = [...host.querySelectorAll<HTMLElement>(".qzk-legend")];
    const grid = a!.querySelector<HTMLElement>(".qzk-legend-grid")!;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this === a) return own(Number(grid.style.getPropertyValue("--lg-n")));
      if (this === b) return rect(410, 30, 200, 20);
      if (this === host) return rect(0, 0, 800, 400);
      return this.contains(a!) ? rect(0, 50, 400, 350) : rect(400, 50, 400, 350);
    });
    document.body.appendChild(host);
    fitPanelLegend(a!, 3, true);
    host.remove();
    return { el: a!, columns: grid.style.getPropertyValue("--lg-n") };
  }

  // round four, finding 9
  it("takes fewer columns rather than run into the next panel's legend", () => {
    const { el, columns } = pair((n) => rect(10, 30, n * 160, 20)); // both over the panels, which start at 50
    expect(columns).toBe("2");
    expect(el.hasAttribute("data-lg-in")).toBe(false);
  });

  it("goes inside when the drawn box is past its share", () => {
    expect(pair(() => rect(10, 30, 100, 160)).el.hasAttribute("data-lg-in")).toBe(true);
  });
});
