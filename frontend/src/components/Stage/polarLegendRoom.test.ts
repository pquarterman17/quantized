// A polar plot's imported legend above its frame: the circle gives it room at the top, and the lift keeps it off the 90 label.

import { describe, expect, it, vi } from "vitest";

import { legendEl, rect, said, standIn } from "../../lib/legendDom.testkit";
import { aboveRoom, publishFrame, seatPolarAbove, settlePolar } from "./polarLegendRoom";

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
  /** A 400 x 400 canvas, a circle of 300 px that gives way, and a legend of `rows` rows, 3 columns stated, each `col` px wide. */
  function sized(rows: number, col: number, row = 20) {
    const el = document.createElement("div");
    el.innerHTML = `<div></div>`;
    const host = el.firstElementChild as HTMLElement, box = legendEl(rows, 3, "--lg-a: 0");
    el.appendChild(box);
    el.getBoundingClientRect = () => rect(0, 0, 400, 400);
    standIn(box, el, rows, 3, col, row, () => [50, 60]);
    vi.spyOn(host, "clientHeight", "get").mockReturnValue(400);
    vi.spyOn(host, "clientWidth", "get").mockReturnValue(400);
    const circle = (room: number) => ({ cx: 200, radius: 150 - room / 2 });
    return { el, host, circle };
  }

  it("goes inside and takes no room", () => {
    const { el, host, circle } = sized(30, 60);
    seatPolarAbove(host, circle);
    expect(el.hasAttribute("data-lg-in")).toBe(true);
    expect(aboveRoom(host)).toBe(0);
  });

  it("takes fewer columns above when it would leave the canvas", () => {
    const { el, host, circle } = sized(3, 130);
    seatPolarAbove(host, circle);
    expect(said(el, 3).columns).toBe(2);
    expect(el.hasAttribute("data-lg-in")).toBe(false);
    expect(aboveRoom(host)).toBe(44);
  });

  it("is decided again when what was said is gone", () => {
    const { el, host, circle } = sized(3, 130);
    seatPolarAbove(host, circle);
    el.style.removeProperty("--qz-lg-n"); // the legend was hidden, moved or shown by another settle
    seatPolarAbove(host, circle);
    expect(said(el, 3).columns).toBe(2);
    const inside = sized(30, 60);
    seatPolarAbove(inside.host, inside.circle);
    inside.el.removeAttribute("data-lg-in");
    seatPolarAbove(inside.host, inside.circle);
    expect(inside.el.hasAttribute("data-lg-in")).toBe(true);
  });

  it("leaves the circle 60 % of its size", () => {
    const { el, host } = sized(3, 60);
    seatPolarAbove(host, (room) => ({ cx: 200, radius: 150 - 4 * room }));
    expect(el.hasAttribute("data-lg-in")).toBe(true);
  });

  // the labels are on the canvas: what it drew is remembered, and a legend put on one steps off it
  it("a legend put on an angle label by hand steps off it", () => {
    const { el, host } = sized(1, 60);
    const box = el.querySelector<HTMLElement>(".qzk-legend")!, canvas = document.createElement("canvas");
    box.setAttribute("style", "--lg-k: 0,0,0,0");
    host.appendChild(canvas);
    canvas.getBoundingClientRect = () => rect(0, 0, 400, 400);
    vi.spyOn(canvas, "getContext").mockReturnValue({ save() {}, restore() {}, measureText: () => ({ width: 30 }) } as never);
    publishFrame(host, 200, 200, 100);
    settlePolar(host, canvas, [["135°", 80, 65, "12px x", "center", "middle"]]);
    const b = box.getBoundingClientRect();
    expect(b.left >= 95 || b.right <= 65 || b.top >= 71 || b.bottom <= 59).toBe(true);
  });
});
