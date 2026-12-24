// A polar plot's imported legend above its frame: the circle gives it room at the top, and the lift keeps it off the 90 label.

import { describe, expect, it, vi } from "vitest";

import { aboveRoom, publishFrame } from "./polarLegendRoom";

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
