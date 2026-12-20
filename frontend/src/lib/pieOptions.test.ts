import { describe, expect, it } from "vitest";

import { PIE_DEFAULTS, pieKeys, pieWire, readPieOptions, wedgeAt, withPieSlice, type PieWedge } from "./pieOptions";
import { sanitizePlotView } from "./plotviewRead";

describe("readPieOptions: a saved value is validated when it is read", () => {
  it("keeps a well-formed set", () => {
    const o = { startAngle: 45, clockwise: false, labelPlace: "beside", labelParts: ["name", "percent"], valueDecimals: 2, percentDecimals: 0, minPercent: 5, legend: false, size: 80, slices: { a: { color: "#aabbcc", pull: 10, edgeColor: "#000000", edgeWidth: 2 } } };
    expect(readPieOptions(o)).toEqual(o);
  });
  it("drops every field that is the wrong type, out of range or an unknown word", () => {
    const bad = { startAngle: "90", clockwise: 1, labelPlace: "wild", labelParts: ["x"], valueDecimals: 1.5, percentDecimals: 7, minPercent: -1, legend: "no", size: 10, slices: { a: { color: "red", pull: 99, edgeWidth: -1 }, b: 3 } };
    expect(readPieOptions(bad)).toEqual({});
    expect(readPieOptions(null)).toEqual({});
    expect(readPieOptions([1])).toEqual({});
    expect(readPieOptions({ slices: [1] })).toEqual({});
  });
  it("keeps the good part of a slice and the label parts it knows, in order", () => {
    expect(readPieOptions({ labelParts: ["percent", "bogus", "name"], slices: { a: { color: "#aabbcc", pull: 99 } } })).toEqual({ labelParts: ["name", "percent"], slices: { a: { color: "#aabbcc" } } });
  });
  it("survives the workspace sanitizer untouched and a non-object is dropped there", () => {
    expect(sanitizePlotView({ pie: { startAngle: 10 } }).pie).toEqual({ startAngle: 10 });
    expect(sanitizePlotView({ pie: "x" }).pie).toBeUndefined();
    expect(sanitizePlotView({}).pie).toBeUndefined();
  });
});

describe("pieWire", () => {
  const labels = ["a", "b", "c"];
  it("sends nothing for the defaults", () => {
    expect(pieWire(undefined, labels, null)).toEqual({});
    expect(pieWire({ startAngle: PIE_DEFAULTS.startAngle, labelPlace: "auto", legend: true, size: 100, percentDecimals: 1, minPercent: 3, labelParts: ["percent"] }, labels, null)).toEqual({});
  });
  it("keys a slice by its label and fills the other categories from the theme", () => {
    const w = pieWire({ slices: { b: { color: "#112233", pull: 20, edgeColor: "#ff0000", edgeWidth: 0 } } }, labels, ["#1", "#2"]);
    expect(w.colors).toEqual(["#1", "#112233", "#1"]);
    expect(w.pull).toEqual([0, 0.2, 0]);
    expect(w.edge_colors).toEqual([null, "#ff0000", null]);
    expect(w.edge_widths).toEqual([null, 0, null]);
  });
  it("follows the label when rows are reordered", () => {
    const o = { slices: { b: { pull: 30 } } };
    expect(pieWire(o, ["a", "b", "c"], null).pull).toEqual([0, 0.3, 0]);
    expect(pieWire(o, ["c", "b", "a"], null).pull).toEqual([0, 0.3, 0]);
    expect(pieWire(o, ["b", "a", "c"], null).pull).toEqual([0.3, 0, 0]);
    expect(pieWire(o, ["x", "y"], null).pull).toBeUndefined(); // a label that is gone styles nothing
  });
  it("uses matplotlib's cycle for a recoloured slice when the theme has none", () => {
    expect(pieWire({ slices: { a: { color: "#010203" } } }, labels, null).colors).toEqual(["#010203", "C1", "C2"]);
  });
});

describe("withPieSlice", () => {
  it("adds, replaces and removes a slice, and the empty slices key with it", () => {
    const one = withPieSlice({ legend: false }, "a", { pull: 5 });
    expect(one).toEqual({ legend: false, slices: { a: { pull: 5 } } });
    expect(withPieSlice(one, "a", {})).toEqual({ legend: false });
  });
});

describe("wedgeAt", () => {
  // a right half (a0 -90 to a1 90) and a left half, centre (100, 100), radius 80, one pulled 10 px right
  const wedges: PieWedge[] = [
    { ring: 0, index: 0, cx: 100, cy: 100, r0: 0, r1: 80, a0: -90, a1: 90 },
    { ring: 0, index: 1, cx: 110, cy: 100, r0: 0, r1: 80, a0: 90, a1: 270 },
  ];
  it("finds the wedge under a pixel, y down", () => {
    expect(wedgeAt(wedges, 150, 100)?.index).toBe(0);
    expect(wedgeAt(wedges, 60, 100)?.index).toBe(1);
    expect(wedgeAt(wedges, 150, 60)?.index).toBe(0); // above the middle, on the right
  });
  it("finds nothing outside the pie, and the hole of a ring", () => {
    expect(wedgeAt(wedges, 400, 400)).toBeNull();
    expect(wedgeAt([{ ...wedges[0], r0: 30 }], 105, 100)).toBeNull();
  });
  it("handles an angle span that crosses 360", () => {
    const w: PieWedge = { ring: 0, index: 0, cx: 0, cy: 0, r0: 0, r1: 10, a0: 350, a1: 370 };
    expect(wedgeAt([w], 5, 0.5)).toBe(w); // 354 degrees, inside
    expect(wedgeAt([w], 5, -0.5)).toBe(w); // 6 degrees, inside
    expect(wedgeAt([w], 5, 5)).toBeNull(); // 315 degrees
    expect(wedgeAt([w], 5, -5)).toBeNull(); // 45 degrees
  });
});

describe("pieKeys", () => {
  it("is the name, and the name plus an occurrence number for a later row with the same name", () => {
    expect(pieKeys(["a", "b", "a", "a", "b"])).toEqual(["a", "b", "a#2", "a#3", "b#2"]);
  });
  it("stays unique even against a row literally named like a key", () => {
    const keys = pieKeys(["a", "a#2", "a"]);
    expect(new Set(keys).size).toBe(3);
    expect(keys[0]).toBe("a");
    expect(keys[1]).toBe("a#2");
  });
});
