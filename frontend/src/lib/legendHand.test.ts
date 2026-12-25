import { afterEach, describe, expect, it } from "vitest";

import { sanitizeFigureOverrides } from "./figureOverridesParse";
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
    [0.3, -0.19999999, [0.3, 0.00000001, 0, 1]], // flush above, a rounding error inside
  ] as const)("pins the edge nearest the frame (%s, %s)", (x, y, want) => {
    handPlace(FRAME.left + x * 400, FRAME.top + y * 300, 100, 60, stageAt()).forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
  });
});

describe("handPlace, a box longer than the frame", () => {
  it("pins its top, not the bottom it overhangs by", () => {
    expect(handPlace(FRAME.left + 40, FRAME.top + 30, 100, 450, stageAt())).toEqual([0.1, 0.1, 0, 0]);
  });
});

describe("the wire", () => {
  it("sends a hand placement as loc hand", () => {
    expect(freeLegendWire([0.95, 0.05, 1, 0])).toEqual({ loc: "axes", anchor: [0.95, 0.05], pin: [1, 0] });
  });

  const rect = (r: { left: number; top: number; width: number; height: number }) => () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height }) as DOMRect;
  /** A plot on screen showing the older position `xy`, its box at `left`. */
  const shown = (xy: [number, number], left: number, cls = "qzk-stage") => {
    const stage = document.createElement("div");
    stage.className = cls;
    for (const [k, v] of Object.entries(FRAME)) stage.style.setProperty(`--qz-frame-${k}`, `${v}px`);
    const box = document.createElement("div");
    box.className = "qzk-legend";
    const style = legendBoxStyle(null, xy, null) as Record<string, string | number>;
    box.style.setProperty("--lg-k", String(style["--lg-k"]));
    stage.getBoundingClientRect = rect({ left: 0, top: 0, width: 500, height: 360 });
    box.getBoundingClientRect = rect({ left, top: 36, width: 100, height: 60 });
    stage.appendChild(box);
    document.body.appendChild(stage);
    return stage;
  };
  afterEach(() => document.body.replaceChildren());

  it("measures an older stage position from the box that shows it", () => {
    const xy: [number, number] = [0.7, 0.1];
    shown(xy, 350);
    const wire = freeLegendWire(xy);
    expect(wire.pin).toEqual([1, 0]);
    expect(wire.point![0]).toBeCloseTo((450 - 60) / 400, 9);
    expect(wire.point![1]).toBeCloseTo((36 - 20) / 300, 9);
    expect(wire.anchor[0]).toBeCloseTo((350 - 60) / 400, 9); // its top left, by which a release that reads no pin hangs it
    expect(wire.anchor[1]).toBeCloseTo((36 - 20) / 300, 9);
  });

  // v0.61.0 reads no pin and hangs the box by its top left at the anchor: far off for a box pinned by another corner
  it("sends the box's top left corner beside the pinned point", () => {
    const xy = [1.1, 0.4, 1, 0] as [number, number, 0 | 1, 0 | 1];
    shown(xy as never, 400);
    const wire = freeLegendWire(xy);
    expect(wire).toMatchObject({ point: [1.1, 0.4], pin: [1, 0] });
    expect(wire.anchor[0]).toBeCloseTo((400 - 60) / 400, 9);
    document.body.replaceChildren();
    expect(freeLegendWire(xy)).toEqual({ loc: "axes", anchor: [1.1, 0.4], pin: [1, 0] }); // no box to measure
  });

  it("measures from a copy of the position, which is what a figure document holds", () => {
    const xy: [number, number] = [0.7, 0.1];
    shown(xy, 350);
    expect(freeLegendWire(structuredClone(xy)).pin).toEqual([1, 0]);
  });

  it("never measures a box drawn from other numbers", () => {
    shown([0.7, 0.11], 350);
    expect(freeLegendWire([0.7, 0.1])).toEqual({ loc: "axes", anchor: [0.7, 0.1], pin: [0, 0] });
  });

  /** Rows of a hand box on screen at these lefts, their names this high, the arrows this wide (in the row's line). */
  const rowsIn = (box: HTMLElement, lefts: number[], high: number, arrows = 0) => {
    for (const left of lefts) {
      const it = document.createElement("div");
      it.className = "it";
      it.style.fontSize = "15px";
      it.getBoundingClientRect = rect({ left, top: 0, width: 60, height: high });
      Object.defineProperty(it, "offsetHeight", { value: arrows ? Math.max(26, high) : high });
      const name = it.appendChild(document.createElement("span")), strip = document.createElement("span");
      name.className = "qzk-legend-label";
      name.style.fontSize = "15px";
      Object.defineProperty(name, "offsetHeight", { value: high });
      strip.className = "qzk-legend-reorder";
      strip.style.marginLeft = "6px";
      Object.defineProperty(strip, "offsetWidth", { value: arrows });
      if (arrows) it.appendChild(strip);
      box.appendChild(it);
    }
  };

  it("sends the columns the box has on screen, and its width only where names wrap", () => {
    const xy = [0.1, 0.9, 0, 1] as unknown as [number, number];
    rowsIn(shown(xy, 100).firstElementChild as HTMLElement, [100, 170, 240, 100, 170, 240], 18);
    expect(freeLegendWire(xy)).toMatchObject({ columns: 3 });
    expect(freeLegendWire(xy).width).toBeUndefined();
    document.body.replaceChildren();
    const box = shown(xy, 100).firstElementChild as HTMLElement;
    rowsIn(box, [100, 100], 36);
    expect(freeLegendWire(xy)).toMatchObject({ columns: 1, width: box.getBoundingClientRect().width / FRAME.width });
  });

  it("does not take the room of the reorder arrows for a wrapped name, nor for the box's width", () => {
    const xy = [0.1, 0.9, 0, 1] as unknown as [number, number];
    rowsIn(shown(xy, 100).firstElementChild as HTMLElement, [100, 200], 17, 14);
    expect(freeLegendWire(xy)).toMatchObject({ columns: 2 });
    expect(freeLegendWire(xy).width).toBeUndefined();
    document.body.replaceChildren();
    const box = shown(xy, 100).firstElementChild as HTMLElement;
    rowsIn(box, [100, 200], 34, 14);
    expect(freeLegendWire(xy).width).toBeCloseTo((box.getBoundingClientRect().width - 40) / FRAME.width, 9);
  });

  // the export made such a box up to twice as wide: its names were sent as names on one line
  it("sends the size of the box, and the width of one the user sized though no name wraps", () => {
    const xy = [0.1, 0.9, 0, 1] as unknown as [number, number];
    const box = shown(xy, 100).firstElementChild as HTMLElement;
    rowsIn(box, [100, 100], 18);
    expect(freeLegendWire(xy)).toMatchObject({ size: [100 / 400, 60 / 300] });
    expect(freeLegendWire(xy).width).toBeUndefined();
    box.style.width = "100px";
    expect(freeLegendWire(xy)).toMatchObject({ size: [100 / 400, 60 / 300], width: 100 / 400 });
  });

  it("falls back when two boxes drawn from the same numbers disagree", () => {
    const xy: [number, number] = [0.7, 0.1];
    shown(xy, 350);
    shown(xy, 200, "qzk-bg-stage");
    expect(freeLegendWire(xy)).toEqual({ loc: "axes", anchor: [0.7, 0.1], pin: [0, 0] });
  });

  it("sends an older position nothing shows as the same frame fraction from the top left", () => {
    expect(freeLegendWire([0.7, 0.1])).toEqual({ loc: "axes", anchor: [0.7, 0.1], pin: [0, 0] });
  });
});

describe("the stored value", () => {
  it("keeps four numbers, and older pairs as they were", () => {
    expect(legendPlaceOrNull([1.1, -0.05, 0, 1])).toEqual([1.1, -0.05, 0, 1]);
    expect(legendPlaceOrNull([0.2, 0.3])).toEqual([0.2, 0.3]);
    expect(legendPlaceOrNull([0.2, 0.3, 2, 0])).toBeNull();
    expect(legendPlaceOrNull([0.2, NaN, 0, 0])).toBeNull();
    expect(legendPlaceOrNull([0.2, 0.3, 1, 0, 180])).toEqual([0.2, 0.3, 1, 0, 180]); // the width its names wrap at
    expect(legendPlaceOrNull([0.2, 0.3, 1, 0, -4])).toEqual([0.2, 0.3, 1, 0]);
  });

  it("pins the right and bottom edges with CSS right / bottom", () => {
    const style = legendBoxStyle(null, [0.95, 0.9, 1, 1], null)!;
    expect(style.left).toBe("auto");
    expect(style.top).toBe("auto");
    expect(style.right).toContain("var(--qz-frame-width, 100%) * 0.95");
    expect(style.bottom).toContain("var(--qz-frame-height, 100%) * 0.9");
  });

  it("keeps its pin through the persisted-override sanitizer", () => {
    const legend = { show: true, loc: "axes", anchor: [0.9, 0.1] as [number, number], pin: [1, 0] as [number, number] };
    expect(sanitizeFigureOverrides({ legend })?.legend).toEqual(legend);
    expect(sanitizeFigureOverrides({ legend: { ...legend, pin: [2, 0] } })?.legend).not.toHaveProperty("pin");
    const laid = { ...legend, columns: 6, width: 0.4, size: [0.4, 0.2] as [number, number] };
    expect(sanitizeFigureOverrides({ legend: laid })?.legend).toEqual(laid);
    expect(sanitizeFigureOverrides({ legend: { ...legend, columns: 2.5, width: -1, size: [0.4, -1] as [number, number] } })?.legend).toEqual(legend);
  });

  it("does not let a free box's width depend on where it stands", () => {
    expect(legendBoxStyle(null, [0.95, 0.9, 1, 1], null)).toMatchObject({ width: "max-content" });
    // an older two-number place is drawn as the release that saved it drew it: no width of ours
    expect(legendBoxStyle(null, [0.2, 0.3], null)).not.toHaveProperty("width");
    expect(legendBoxStyle(null, [0.2, 0.3], [120, 80])).toMatchObject({ width: 120, height: 80 });
  });

  it("is not copied into a figure document's own overrides by a legend edit", () => {
    const effective = { legend: { show: true, loc: "axes", anchor: [0.9, 0.1] as [number, number], pin: [1, 0] as [number, number], columns: 1, width: 0.3, size: [0.3, 0.2] as [number, number] } };
    const next = { legend: { ...effective.legend, frame: true } };
    expect(publicationOverridesDelta(effective, next, null)?.legend).toEqual({ show: true, frame: true });
  });
});
