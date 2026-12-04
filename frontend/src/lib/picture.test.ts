import { describe, expect, it } from "vitest";

import wire from "../../../tests/fixtures/wire/picture_view.json";
import { PICTURE_MARGIN, pictureFrame, readPicture, toPx, withPictureView } from "./picture";

const block = (over: Record<string, unknown> = {}) => ({ v: 1, png: "iVBORw0KGgo=", width: 400, height: 300, shownWidth: 400, shownHeight: 300, mode: "RGB", notes: ["a note"], x: [0, 400], y: [0, 300], ...over });
const read = (over: Record<string, unknown> = {}) => readPicture({ picture: block(over) });

describe("readPicture", () => {
  it("reads a well-formed block", () => {
    expect(read({ scaleBar: { corner: "tl", color: "#ff0000", length: 50 }, texts: [{ x: 1, y: 2, text: "hi" }] })).toMatchObject({ width: 400, scaleBar: { corner: "tl", length: 50 }, texts: [{ x: 1, y: 2, text: "hi" }] });
  });
  it("reads nothing from anything malformed: no picture, never a half one", () => {
    for (const bad of [{ v: 2 }, { png: "" }, { png: "<script>" }, { width: 0 }, { width: 1.5 }, { shownHeight: -1 }, { x: [1, 1] }, { x: [0] }, { y: [0, NaN] }, { png: "A".repeat(17_000_001) }]) {
      expect(read(bad), JSON.stringify(bad).slice(0, 40)).toBeNull();
    }
    expect(readPicture({})).toBeNull();
    expect(readPicture({ picture: [1] })).toBeNull();
    expect(readPicture(undefined)).toBeNull();
  });
  it("cleans its parts: a bad corner, junk notes, more than 200 texts", () => {
    const b = read({ scaleBar: { corner: "zz", color: "red" }, texts: Array.from({ length: 300 }, (_v, i) => ({ x: i, y: 0, text: `t${i}` })).concat([{ x: Number.NaN, y: 0, text: "x" }] as never), notes: ["ok", 3] })!;
    expect(b.scaleBar).toEqual({ corner: "br", color: "#ffffff" });
    expect(b.texts).toHaveLength(200);
    expect(b.notes).toEqual(["ok"]);
  });
});

describe("the frame", () => {
  it("has the picture's own pixel aspect for any stage, whatever the limits", () => {
    for (const c of wire.box) {
      for (const [w, h] of [[900, 500], [500, 900], [300, 300]] as const) {
        const f = pictureFrame(w, h, c.shownWidth, c.shownHeight);
        expect(f.h / f.w).toBeCloseTo(c.aspect, 9);
        expect(f.x).toBeGreaterThanOrEqual(PICTURE_MARGIN.left - 1e-9);
        expect(f.x + f.w).toBeLessThanOrEqual(w - PICTURE_MARGIN.right + 1e-9);
        expect(f.y + f.h).toBeLessThanOrEqual(h - PICTURE_MARGIN.bottom + 1e-9);
      }
    }
  });
  it("puts the value at the top edge at the top of the frame, reversed limits included", () => {
    const f = { x: 10, y: 20, w: 200, h: 100 };
    expect(toPx({ x: [0, 4], y: [0, 2] }, f, 0, 2)).toEqual([10, 20]); // left, top
    expect(toPx({ x: [0, 4], y: [0, 2] }, f, 4, 0)).toEqual([210, 120]); // right, bottom
    expect(toPx({ x: [4, 0], y: [2, 0] }, f, 4, 0)).toEqual([10, 20]); // reversed: the value at the left/top EDGE is 4 / 0; the picture does not turn
  });
});

describe("withPictureView", () => {
  it("replaces the view and never the picture", () => {
    const b = read()!;
    const n = withPictureView(b, { x: [1, 2], texts: [{ x: 0, y: 0, text: "a" }] });
    expect(n.png).toBe(b.png);
    expect(n.x).toEqual([1, 2]);
    expect(withPictureView(n, { clear: ["texts"] }).texts).toBeUndefined();
  });
});
