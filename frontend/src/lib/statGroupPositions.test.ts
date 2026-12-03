import { describe, expect, it } from "vitest";
import wire from "../../../tests/fixtures/wire/stat_box_positions.json";
import { groupPositions, positionsWire, withPositions } from "./statGroupPositions";
import type { AxisSlot } from "./groupAxis";

describe("the boxes of a page with a proven pitch", () => {
  it.each(wire.cases)("stand where the wire fixture says: $texts", (c) => {
    const got = groupPositions(c.texts, wire.pitch);
    if (c.positions === null) expect(got).toBeNull();
    else c.positions.forEach((x, i) => expect(got?.[i]).toBeCloseTo(x, 9));
  });
  it("refuse a bad pitch or an empty axis", () => {
    expect(groupPositions([], 0.8)).toBeNull();
    expect(groupPositions(["a"], 0)).toBeNull();
    expect(groupPositions(["a"], Number.NaN)).toBeNull();
    expect(groupPositions(["a", "a"], 1)).toEqual([1, 2]); // pitch 1 is the even layout
  });
  it("go onto the slots and the export request, and only when every slot has one", () => {
    const slots = [{ label: "a", group: 0, n: 1 }, { label: "b", group: 1, n: 1 }] as AxisSlot[];
    expect(withPositions(slots, [1.1, 1.9]).map((s) => s.x)).toEqual([1.1, 1.9]);
    expect(withPositions(slots, [1.1]).map((s) => s.x)).toEqual([undefined, undefined]); // length mismatch: no claim
    expect(positionsWire(withPositions(slots, [1.1, 1.9]))).toEqual({ x_positions: [1.1, 1.9] });
    expect(positionsWire(slots)).toEqual({});
    expect(positionsWire(null)).toEqual({});
  });
});
