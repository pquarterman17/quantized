import { describe, expect, it } from "vitest";

import { handPlace } from "./legendHand";
import { freeLegendWire } from "./legendHandWire";
import { legendPlaceOrNull } from "./plotview";
import { legendBoxStyle } from "../components/Stage/useLegendBox";
import { publicationOverridesDelta } from "../components/workshops/figurebuilder/canonicalOverrides";

const FRAME = { left: 60, top: 20, width: 400, height: 300 };
const stageAt = (): HTMLElement => {
  const stage = document.createElement("div");
  for (const [k, v] of Object.entries(FRAME)) stage.style.setProperty(`--qz-frame-${k}`, `${v}px`);
  stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 360 }) as DOMRect;
  return stage;
};

describe("handPlace", () => {
  it.each([
    [0.05, 0.05, [0.05, 0.05, 0, 0]],
    [0.7, 0.05, [0.95, 0.05, 1, 0]],
    [0.05, 0.7, [0.05, 0.9, 0, 1]],
    [0.7, 0.7, [0.95, 0.9, 1, 1]],
    [-0.1, 0.3, [-0.1, 0.3, 0, 0]], // hanging off the left edge
    [0.3, -0.25, [0.3, -0.05, 0, 1]], // wholly above: its bottom edge is pinned
    [1.1, 0.1, [1.1, 0.1, 0, 0]], // wholly right of the frame
  ] as const)("pins the edge nearest the frame (%s, %s)", (x, y, want) => {
    handPlace(FRAME.left + x * 400, FRAME.top + y * 300, 100, 60, stageAt()).forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
  });
});

describe("the wire", () => {
  it("sends a hand placement as loc hand", () => {
    expect(freeLegendWire([0.95, 0.05, 1, 0])).toEqual({ loc: "hand", anchor: [0.95, 0.05], pin: [1, 0] });
  });

  it("measures an older stage position from the box that shows it", () => {
    const stage = document.createElement("div");
    stage.className = "qzk-stage";
    for (const [k, v] of Object.entries(FRAME)) stage.style.setProperty(`--qz-frame-${k}`, `${v}px`);
    const box = document.createElement("div");
    box.className = "qzk-legend";
    Object.assign(box.style, legendBoxStyle(null, [0.7, 0.1], null));
    const rect = (r: { left: number; top: number; width: number; height: number }) => () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height }) as DOMRect;
    stage.getBoundingClientRect = rect({ left: 0, top: 0, width: 500, height: 360 });
    box.getBoundingClientRect = rect({ left: 350, top: 36, width: 100, height: 60 });
    stage.appendChild(box);
    document.body.appendChild(stage);
    const wire = freeLegendWire([0.7, 0.1]);
    stage.remove();
    expect(wire.pin).toEqual([1, 0]);
    expect(wire.anchor[0]).toBeCloseTo((450 - 60) / 400, 9);
    expect(wire.anchor[1]).toBeCloseTo((36 - 20) / 300, 9);
  });

  it("sends an older position nothing shows as the same frame fraction from the top left", () => {
    expect(freeLegendWire([0.7, 0.1])).toEqual({ loc: "hand", anchor: [0.7, 0.1], pin: [0, 0] });
  });
});

describe("the stored value", () => {
  it("keeps four numbers, and older pairs as they were", () => {
    expect(legendPlaceOrNull([1.1, -0.05, 0, 1])).toEqual([1.1, -0.05, 0, 1]);
    expect(legendPlaceOrNull([0.2, 0.3])).toEqual([0.2, 0.3]);
    expect(legendPlaceOrNull([0.2, 0.3, 2, 0])).toBeNull();
    expect(legendPlaceOrNull([0.2, NaN, 0, 0])).toBeNull();
  });

  it("pins the right and bottom edges with CSS right / bottom", () => {
    const style = legendBoxStyle(null, [0.95, 0.9, 1, 1], null)!;
    expect(style.left).toBe("auto");
    expect(style.top).toBe("auto");
    expect(style.right).toContain("var(--qz-frame-width, 100%) * 0.95");
    expect(style.bottom).toContain("var(--qz-frame-height, 100%) * 0.9");
  });

  it("is not copied into a figure document's own overrides by a legend edit", () => {
    const effective = { legend: { show: true, loc: "hand", anchor: [0.9, 0.1] as [number, number], pin: [1, 0] } };
    const next = { legend: { ...effective.legend, frame: true } };
    expect(publicationOverridesDelta(effective, next, null)?.legend).toEqual({ show: true, frame: true });
  });
});
