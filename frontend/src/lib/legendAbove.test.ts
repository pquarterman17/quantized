import { afterEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { settleLegend } from "./legendAbove";
import { fitPanelLegend, onPageRoom, reserveAbove, ridingLegend, seatPage, withAboveLegends, yieldAbove } from "./legendAboveRoom";
import { legendEl, rect, said, standIn } from "./legendDom.testkit";

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

/** A stage 400 x 300 whose plot host starts at 8 (and `--qz-lg-room` lower): 60 px of numbers under its frame. */
function single(rows: number, stated: number, col: number, row = 20, high = 300) {
  const el = document.createElement("div");
  el.className = "qzk-stage";
  el.innerHTML = `<div><div class="uplot"></div></div>`;
  const box = legendEl(rows, stated, "--lg-a: 0");
  el.appendChild(box);
  document.body.appendChild(el);
  const host = el.firstElementChild as HTMLElement, root = host.firstElementChild as HTMLElement;
  const room = () => parseFloat(el.style.getPropertyValue("--qz-lg-room")) || 0, tall = () => high - 16 - room();
  el.getBoundingClientRect = () => rect(0, 0, 400, high);
  Object.defineProperty(host, "clientHeight", { get: tall });
  root.getBoundingClientRect = () => rect(0, 8 + room(), 400, tall());
  const over = { offsetTop: 14, getBoundingClientRect: () => rect(40, 8 + room(), 350, tall() - 60) };
  standIn(box, el, rows, stated, col, row, (_w, h) => (el.hasAttribute("data-lg-in") ? [40, 12] : [40, 8 + room() - h]));
  return { el, box, root, u: { root, over } as unknown as uPlot, frame: () => tall() - 60 };
}

describe("a single plot's legend above its frame", () => {
  it("takes its room from the plot's host, and leaves the plot 60 %", () => {
    const { el, box, u } = single(4, 2, 100);
    settleLegend(u, el);
    expect(el.style.getPropertyValue("--qz-lg-room")).toBe("44px");
    expect(el.style.getPropertyValue("--qz-lg-lift")).toBe("14px");
    expect(box.getAttribute("style")).toBe("--lg-a: 0"); // nothing is written on the box
    const tall = single(6, 1, 100); // 124 px of 224: 60 % would not be left
    const before = tall.frame();
    settleLegend(tall.u, tall.el);
    expect(tall.frame()).toBeGreaterThanOrEqual(0.6 * before);
  });

  // review four, finding 12: seated again by its own room, the plot was built 60 times a second
  it("comes to rest: a redraw that changes nothing writes nothing", async () => {
    const { el, u } = single(6, 2, 170);
    settleLegend(u, el);
    let n = 0;
    new MutationObserver((l) => { n += l.length; }).observe(el, { attributes: true, subtree: true });
    for (let i = 0; i < 5; i++) settleLegend(u, el);
    await Promise.resolve();
    expect(n).toBe(0);
  });

  it("decides nothing for a plot that is being built", () => {
    const { el, u, root } = single(4, 2, 100);
    root.getBoundingClientRect = () => rect(0, 0, 0, 0);
    settleLegend(u, el);
    expect(el.style.getPropertyValue("--qz-lg-room")).toBe("");
    expect(el.hasAttribute("data-lg-in")).toBe(false);
  });

  it("takes fewer columns when the row is too wide, and stands inside when nothing fits", () => {
    const narrow = single(4, 4, 150);
    settleLegend(narrow.u, narrow.el);
    expect(said(narrow.el, 4).columns).toBe(2);
    expect(narrow.el.hasAttribute("data-lg-in")).toBe(false);
    const low = single(6, 1, 100, 20, 200);
    settleLegend(low.u, low.el);
    expect(low.el.hasAttribute("data-lg-in")).toBe(true);
    expect(low.el.style.getPropertyValue("--qz-lg-room")).toBe(""); // and takes nothing from the plot
  });

  it("seats a box that replaces the first, and lets go of the room when the legend is moved away", async () => {
    const { el, box, u } = single(4, 2, 100);
    settleLegend(u, el);
    box.setAttribute("style", "--lg-k: 0.1,0.1,0,0");
    await Promise.resolve();
    expect(el.style.getPropertyValue("--qz-lg-room")).toBe("");
    box.setAttribute("style", "--lg-a: 0");
    await Promise.resolve();
    expect(el.style.getPropertyValue("--qz-lg-room")).toBe("44px");
    box.remove();
    await Promise.resolve();
    expect(el.style.getPropertyValue("--qz-lg-room")).toBe("");
  });
});

// review five, finding 3: the room was given back when the legend was hidden, and the seat still counted as decided
describe("a legend hidden and shown again", () => {
  it("is given its room again on a single plot", async () => {
    const { el, box, u } = single(4, 2, 100);
    settleLegend(u, el);
    for (let i = 0; i < 12; i++) {
      box.remove();
      await Promise.resolve();
      expect(el.style.getPropertyValue("--qz-lg-room")).toBe("");
      el.appendChild(box);
      await Promise.resolve();
      expect(el.style.getPropertyValue("--qz-lg-room")).toBe("44px");
    }
  });

  it("is seated again on a page, however often", () => {
    const { host, parts } = page([{ left: 40, top: 200, rows: 3, stated: 3, col: 140 }]);
    seatPage(host);
    const { div, layer } = parts[0]!;
    for (let i = 0; i < 12; i++) { // the page is built anew each time: nothing is said on its new elements
      const next = div.cloneNode(true) as HTMLElement;
      host.replaceChild(next, host.querySelector(".qzk-spatial-panel")!);
      const over = next.querySelector<HTMLElement>(".u-over")!, l = next.lastElementChild as HTMLElement, b = l.firstElementChild as HTMLElement;
      l.removeAttribute("style"); l.removeAttribute("data-lg-n"); l.removeAttribute("data-lg-fit"); l.removeAttribute("data-lg-tight");
      over.getBoundingClientRect = () => rect(40, 200, 300, 200);
      standIn(b, l, 3, 3, 140, 20, (_w, h) => [40, 190 - h]);
      seatPage(host);
      expect(said(l, 3).columns).toBe(2);
    }
    expect(layer).toBeDefined();
  });
});

interface Spec { left: number; top: number; rows?: number; stated?: number; col?: number; align?: number }
/** A page 800 x 600 of panels 300 x 200 (frames), each with 10 px of band over its frame and a legend above it. */
function page(specs: Spec[], letters: DOMRect[] = []) {
  const host = document.createElement("div");
  host.getBoundingClientRect = () => rect(0, 0, 800, 600);
  const parts = specs.map(({ left, top, rows = 2, stated = 2, col = 100, align = 0 }) => {
    const div = document.createElement("div");
    div.className = "qzk-spatial-panel";
    div.innerHTML = `<div class="u-over"></div><div class="qzk-spatial-legend-layer"></div>`;
    host.appendChild(div);
    const layer = div.lastElementChild as HTMLElement, box = legendEl(rows, stated, `--lg-a: ${align}`, "qzk-legend qzk-spatial-legend");
    layer.appendChild(box);
    const y = () => top + (Number(div.dataset.lgAbove) || 0);
    (div.firstElementChild as HTMLElement).getBoundingClientRect = () => rect(left, y(), 300, 200);
    standIn(box, layer, rows, stated, col, 20, (w, h) => [left + align * (300 - w), layer.hasAttribute("data-lg-in") ? y() + 4 : y() - 10 - h]);
    return { div, layer, box, inside: () => layer.hasAttribute("data-lg-in") };
  });
  letters.forEach((r) => { const l = document.createElement("div"); l.dataset.pageLabel = "x"; l.textContent = "(a)"; l.getBoundingClientRect = () => r; host.appendChild(l); });
  document.body.appendChild(host);
  return { host, parts };
}

describe("the legends above a page's panels", () => {
  it("are seated over their own frames", () => {
    const { host, parts } = page([{ left: 40, top: 100 }, { left: 400, top: 100 }]);
    seatPage(host);
    expect(parts.map((p) => p.inside())).toEqual([false, false]);
  });

  // review four, finding 9: one panel's legend took the whole row and its neighbour went inside
  it("are no wider than their own frame", () => {
    const { host, parts } = page([{ left: 40, top: 200, rows: 3, stated: 3, col: 140 }, { left: 400, top: 200, rows: 3, stated: 3, col: 140, align: 1 }]);
    seatPage(host);
    expect(parts.map((p) => [p.inside(), said(p.layer, 3).columns])).toEqual([[false, 2], [false, 2]]);
  });

  // review four, finding 7: the legend was printed over the page letter
  it("step beside a page letter, and stand inside when they cannot", async () => {
    const letter = rect(38, 62, 20, 20);
    const beside = page([{ left: 40, top: 100 }], [letter]);
    seatPage(beside.host);
    const b = beside.parts[0]!.box.getBoundingClientRect();
    expect(beside.parts[0]!.inside()).toBe(false);
    expect(b.left >= 58 || b.bottom <= 62).toBe(true);
    const full = page([{ left: 40, top: 40, rows: 1, stated: 1, col: 420 }], [rect(38, 0, 304, 60)]);
    seatPage(full.host);
    await Promise.resolve();
    expect(full.parts[0]!.inside()).toBe(true);
  });

  it("ask the page for the room they lack, and give back what they do not use", async () => {
    const lacks = page([{ left: 40, top: 20 }]);
    const again = vi.fn();
    onPageRoom(lacks.host, again);
    seatPage(lacks.host);
    expect(again).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(lacks.parts[0]!.inside()).toBe(false);
    const spare = page([{ left: 40, top: 100, rows: 12, stated: 1 }]); // 240 px high over a frame of 200
    spare.parts[0]!.div.dataset.lgAbove = "50";
    seatPage(spare.host);
    expect(spare.parts[0]!.inside()).toBe(true);
    expect(spare.parts[0]!.div.dataset.lgAbove).toBeUndefined();
  });

  // a small window: frames narrower than the smallest legend, which printed each legend over the next one
  it("keep off one another when they are larger than their frames", () => {
    const { host, parts } = page([{ left: 40, top: 60, rows: 30, stated: 1, col: 900 }, { left: 400, top: 60, rows: 30, stated: 1, col: 900 }]);
    seatPage(host);
    const [a, b] = parts.map((p) => p.box.getBoundingClientRect());
    expect(parts.map((p) => p.inside())).toEqual([true, true]);
    expect(a!.width).toBeGreaterThan(300);
    expect(a!.right <= b!.left || b!.right <= a!.left || a!.bottom <= b!.top || b!.bottom <= a!.top).toBe(true);
  });

  it("keep off the panel above", () => {
    const { host, parts } = page([{ left: 40, top: 100 }, { left: 40, top: 310 }]); // 10 px between the frames
    seatPage(host);
    expect(parts.map((p) => p.inside())).toEqual([false, true]);
  });

  it("are given room by an estimate first, and none past 30 % of the panel", () => {
    const div = document.createElement("div");
    const rows = Array.from({ length: 12 }, (_, i) => ({ label: `n${i}` }));
    const spec = { legendFrameXY: [0, -1] as [number, number], legendColumns: 1, legendTitle: undefined };
    reserveAbove(div, spec, rows.slice(0, 4), 12, { width: 400, height: 300 });
    const out = [{ l: 1, t: 5, r: 1, b: 1 }];
    expect(withAboveLegends(out, [div])[0]!.t).toBe(5 + Number(div.dataset.lgAbove));
    expect(withAboveLegends(out, [document.createElement("div")])).toBe(out);
    reserveAbove(div, spec, rows, 12, { width: 400, height: 300 });
    expect(div.dataset.lgAbove).toBeUndefined();
  });
});

it("a panel's legend at Origin's own place takes fewer columns until no name breaks", () => {
  const layer = document.createElement("div");
  const el = legendEl(4, 4, "left: 0");
  layer.appendChild(el);
  document.body.appendChild(layer);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => (said(layer, 4).columns > 2 ? 40 : 15));
  fitPanelLegend(el, 4);
  expect(said(layer, 4).columns).toBe(2);
});

it("a panel's column legend wider than its frame takes fewer columns", () => {
  const layer = document.createElement("div"), panel = document.createElement("div"), over = document.createElement("div");
  panel.className = "qzk-spatial-panel";
  over.className = "u-over";
  const el = legendEl(4, 2, "left: 0");
  layer.appendChild(el);
  panel.append(over, layer);
  document.body.appendChild(panel);
  vi.spyOn(over, "offsetWidth", "get").mockReturnValue(163);
  vi.spyOn(el, "offsetWidth", "get").mockImplementation(() => (said(layer, 2).columns > 1 ? 215 : 130));
  fitPanelLegend(el, 2);
  expect(said(layer, 2).columns).toBe(1);
});

// the merge of panel titles and legends above the frame: both were given the same place over the panel
describe("a page whose panels have titles", () => {
  it("is laid out again once its legend stands, so the title can stand beside it, and comes to rest", async () => {
    const { host, parts } = page([{ left: 40, top: 100 }]);
    const again = vi.fn();
    onPageRoom(host, again, true);
    expect(ridingLegend(parts[0]!.div)).toEqual([{ left: 0, top: -30, width: 200, height: 20 }]);
    seatPage(host);
    await Promise.resolve();
    seatPage(host);
    expect(again).toHaveBeenCalledTimes(1);
    const plain = page([{ left: 40, top: 100 }]), never = vi.fn();
    onPageRoom(plain.host, never); // no titles: nothing to place anew
    seatPage(plain.host);
    expect(never).not.toHaveBeenCalled();
  });

  it("puts a legend that leaves the title no room inside, for good", async () => {
    const { host, parts } = page([{ left: 40, top: 100 }]);
    onPageRoom(host, () => undefined, true);
    seatPage(host);
    yieldAbove(host, parts[0]!.div);
    await Promise.resolve();
    expect(parts[0]!.inside()).toBe(true);
    expect(ridingLegend(parts[0]!.div)).toEqual([]);
    seatPage(host);
    expect(parts[0]!.inside()).toBe(true);
  });
});
