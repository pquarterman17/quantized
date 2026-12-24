// A polar plot's imported legend above its frame: the circle gives it room at the top, and the lift keeps it off the 90 label.

import { describe, expect, it, vi } from "vitest";

import { aboveRoom, fitPolarInside, publishFrame, seatPolarAbove } from "./polarLegendRoom";

function stage(style: string) {
  const el = document.createElement("div");
  el.innerHTML = `<div></div><div class="qzk-legend" style="${style}"></div>`;
  const host = el.firstElementChild as HTMLElement;
  vi.spyOn(el.lastElementChild as HTMLElement, "offsetHeight", "get").mockReturnValue(30);
  vi.spyOn(host, "clientHeight", "get").mockReturnValue(400);
  return { el, host };
}

describe("room for a polar legend above the circle", () => {
  it("is the legend's height, and none for any other legend", () => {
    expect(aboveRoom(stage("--lg-a: 0.5").host)).toBe(34);
    expect(aboveRoom(stage("left: 0").host)).toBe(0);
  });

  it("lifts the legend over the angle label", () => {
    const { el, host } = stage("--lg-a: 0");
    publishFrame(host, 100, 100, 50, 22);
    expect(el.style.getPropertyValue("--qz-lg-lift")).toBe("22px");
  });
});

describe("a polar legend with no room above", () => {
  /** A 400 x 400 canvas and a legend `tall(n)` by `wide(n)` px in `n` columns. */
  function sized(tall: (n: number) => number, wide: (n: number) => number) {
    const el = document.createElement("div");
    el.innerHTML = `<div></div><div class="qzk-legend" style="--lg-a: 0"><div class="qzk-legend-grid" style="--lg-n: 3"></div></div>`;
    const host = el.firstElementChild as HTMLElement;
    const box = el.lastElementChild as HTMLElement;
    const n = () => Number(el.style.getPropertyValue("--qz-lg-n") || 3);
    vi.spyOn(box, "offsetHeight", "get").mockImplementation(() => tall(n()));
    vi.spyOn(box, "offsetWidth", "get").mockImplementation(() => wide(n()));
    vi.spyOn(box, "getBoundingClientRect").mockImplementation(() => ({ width: wide(n()), height: tall(n()) }) as DOMRect);
    vi.spyOn(host, "clientHeight", "get").mockReturnValue(400);
    vi.spyOn(host, "clientWidth", "get").mockReturnValue(400);
    return { el, host };
  }

  // round four, finding 8: the room was capped but the legend stayed above, off the top of the stage
  it("goes inside and takes no room", () => {
    const { el, host } = sized(() => 260, () => 150);
    seatPolarAbove(host);
    expect(el.hasAttribute("data-lg-in")).toBe(true);
    expect(aboveRoom(host)).toBe(0);
    fitPolarInside(host, 300);
    expect(el.hasAttribute("data-lg-wrap")).toBe(false);
  });

  it("takes fewer columns above when too wide", () => {
    const { el, host } = sized(() => 40, (n) => n * 180);
    seatPolarAbove(host);
    expect(el.style.getPropertyValue("--qz-lg-n")).toBe("2");
    expect(el.hasAttribute("data-lg-in")).toBe(false);
    expect(aboveRoom(host)).toBe(44);
  });
});
