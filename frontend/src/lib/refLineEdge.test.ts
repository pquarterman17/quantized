// R1 / R2: an Origin axis begin / end line is drawn on the frame's own edge whatever the axis shows, and an imported line outside
// the shown range is silent while a line the person added still says where it went.

import { beforeAll, describe, expect, it } from "vitest";

import { refLineLookWire } from "./refLineLookWire";
import { refLinePlugin } from "./uplotRegionShades";
import type { RefLine } from "./types";

beforeAll(async () => { await import("./uplotRegionShades"); await new Promise((r) => setTimeout(r, 0)); });

const BBOX = { left: 10, top: 5, width: 100, height: 80 };

/** Linear scales over BBOX; `dir` -1 is a reversed axis. */
function draw(lines: RefLine[], x: [number, number], y: [number, number], dir = 1) {
  const moves: [number, number][] = [];
  const texts: string[] = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, stroke() {}, setLineDash() {}, lineTo() {}, fillRect() {},
    moveTo: (a: number, b: number) => void moves.push([a, b]), fillText: (t: string) => void texts.push(t),
    measureText: (t: string) => ({ width: t.length * 6 }), font: "10px sans-serif",
  };
  const scales = { x: { min: x[0], max: x[1], dir, ori: 0 }, y: { min: y[0], max: y[1], dir, ori: 1 } };
  const valToPos = (v: number, key: "x" | "y") => {
    const t = (v - scales[key].min) / (scales[key].max - scales[key].min);
    const f = dir === 1 ? t : 1 - t;
    return key === "x" ? BBOX.left + f * BBOX.width : BBOX.top + (1 - f) * BBOX.height;
  };
  const u = { ctx, bbox: BBOX, scales, valToPos, series: [], axes: [], data: undefined };
  (refLinePlugin(lines, "#000").hooks.draw as (u: never) => void)(u as never);
  return { moves, texts };
}

const end = (axis: "x" | "y", edge: "from" | "to", value: number): RefLine => ({ id: `figref-k-0-${axis}${edge}`, axis, value, edge });

describe("a line on the frame", () => {
  const lines = [end("x", "from", 300), end("x", "to", 1000), end("y", "from", 0), end("y", "to", 100)];
  const onFrame = [[10, 5], [110, 5], [10, 85], [10, 5]];

  it("stands on its edge at the page's range, after a wider or narrower one and on a reversed axis", () => {
    expect(draw(lines, [300, 1000], [0, 100]).moves).toEqual(onFrame);
    expect(draw(lines, [200, 1200], [-10, 150]).moves).toEqual(onFrame); // the stored numbers are inside the box now
    expect(draw(lines, [400, 500], [20, 30]).moves).toEqual(onFrame); // and outside it here: no "(off-scale)" either
    expect(draw(lines, [200, 1200], [-10, 150], -1).moves).toEqual(onFrame);
    expect(draw(lines, [400, 500], [20, 30]).texts).toEqual([]);
  });

  it("shown as its value, the label says the limit at that edge, not the number stored at import", () => {
    const ln: RefLine = { ...end("y", "to", 100), look: { sv: true } };
    expect(draw([ln], [0, 1], [0, 150]).texts).toEqual(["150"]);
    expect(refLineLookWire(ln)).toEqual({ edge: "to", show_value: true });
    expect(refLineLookWire({ ...ln, edge: undefined })).toEqual({ label: "100" });
  });
});

describe("a line outside the shown range", () => {
  it("is silent when imported and marked when the person added it", () => {
    expect(draw([{ id: "figref-k-0-0", axis: "y", value: 3 }, { id: "figref-k-0-1", axis: "x", value: -3 }], [0, 1], [0, 1]).texts).toEqual([]);
    expect(draw([{ id: "ref-1", axis: "y", value: 3 }, { id: "ref-2", axis: "x", value: -3 }], [0, 1], [0, 1]).texts).toEqual([
      "▴ y = 3 (off-scale)", "◂ x = -3 (off-scale)",
    ]);
  });
});
