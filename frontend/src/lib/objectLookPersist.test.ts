// What the object popups write survives a save and a reopen (the sanitizers every `.dwk` window, recipe and plot-spec decor goes
// through), and an old file, which has none of the new keys, reads exactly as before.
import { describe, expect, it } from "vitest";

import { sanitizeAnnotations, sanitizeRefLines, sanitizeShapes } from "./plotviewDecor";
import { sanitizeRegionShades } from "./plotviewSanitize";

const roundTrip = <T,>(v: T): unknown => JSON.parse(JSON.stringify(v));

describe("the object looks persist", () => {
  it("a note's look and frame", () => {
    const a = [{ id: "n", x: 1, y: 2, text: "t", frame: { fill: "none", stroke: "#000000", pad: 8 }, look: { family: "Arial", b: true, i: true, rot: 25, bw: 2, color: "#ff0000" } }];
    expect(sanitizeAnnotations(roundTrip(a))).toEqual(a);
  });
  it("a shape's heads and dash", () => {
    const s = [{ id: "s", kind: "arrow", x1: 0, y1: 0, x2: 1, y2: 1, dash: true, look: { hd: "se", hl: 10, hw: 6, ho: true, ds: "dashdot" } }];
    expect(sanitizeShapes(roundTrip(s))).toEqual(s);
  });
  it("a reference line's look and a shade's opacity", () => {
    const r = [{ id: "r", axis: "y", value: 3, label: "Tc", look: { c: "#112233", w: 2, ds: "solid", o: 0.5, lp: "m", la: "b", sv: true } }];
    expect(sanitizeRefLines(roundTrip(r))).toEqual(r);
    const sh = [{ id: "s", x1: 0, x2: 1, y1: 0, y2: 1, fill: "#336699", opacity: 0.6 }];
    expect(sanitizeRegionShades(roundTrip(sh))).toEqual(sh);
  });
  it("an old file reads as before: no look, no opacity", () => {
    expect(sanitizeAnnotations([{ id: "n", x: 1, y: 2, text: "t" }])).toEqual([{ id: "n", x: 1, y: 2, text: "t" }]);
    expect(sanitizeRefLines([{ id: "r", axis: "x", value: 1 }])[0]).not.toHaveProperty("look");
    expect(sanitizeRegionShades([{ id: "s", x1: 0, x2: 1, y1: 0, y2: 1, fill: "#336699" }])[0]).not.toHaveProperty("opacity");
    expect(sanitizeRegionShades([{ id: "s", x1: 0, x2: 1, y1: 0, y2: 1, fill: "#336699", opacity: 7 }])[0]).not.toHaveProperty("opacity"); // out of range: dropped
  });
});
