// A reference line of the second Y axis (plan item 56, P77): placed on the y2 scale, drawn only on a plot that has one, saved and
// read back, and the old release's reader (which keeps an axis of "x" or "y" only) never meets it as a first-axis line.
import { describe, expect, it } from "vitest";

import { sanitizeRefLines } from "./plotviewDecor";
import { refLinePlugin } from "./uplotRegionShades";
import type { RefLine } from "./types";

function draw(lines: RefLine[], scales: Record<string, unknown>) {
  const moves: { y: number }[] = [];
  const ctx = new Proxy({ font: "10px sans" }, {
    get: (t, k) => (k === "moveTo" ? (_x: number, y: number) => moves.push({ y }) : k === "measureText" ? () => ({ width: 1 }) : k in t ? (t as never)[k] : () => undefined),
    set: () => true,
  });
  const scaleOf: string[] = [];
  const u = { ctx, bbox: { left: 0, top: 0, width: 100, height: 100 }, scales, valToPos: (v: number, key: string) => (scaleOf.push(key), key === "y2" ? 1000 - v : 100 - v) } as never;
  (refLinePlugin(lines, "#000").hooks!.draw as (u: never) => void)(u);
  return { moves, scaleOf };
}

describe("a second-axis reference line", () => {
  it("is placed on the y2 scale, and a first-axis line on y", () => {
    const r = draw([{ id: "a", axis: "y", value: 40 }, { id: "b", axis: "y2", value: 960 }], { y2: {} });
    expect(r.scaleOf).toEqual(["y", "y2"]);
  });
  it("draws nothing on a plot without a second axis", () => {
    const r = draw([{ id: "b", axis: "y2", value: 960 }], {});
    expect(r.scaleOf).toEqual([]);
    expect(r.moves).toEqual([]);
  });
  it("round-trips through the sanitizer; an unknown axis is dropped", () => {
    const got = sanitizeRefLines([{ id: "b", axis: "y2", value: 5 }, { id: "c", axis: "y3", value: 5 }, { id: "d", axis: "y", value: 1 }]);
    expect(got.map((l) => [l.id, l.axis])).toEqual([["b", "y2"], ["d", "y"]]);
  });
});
