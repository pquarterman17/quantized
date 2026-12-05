// A lying bar page names every category it can: smaller type first, then an even step (export twin: tests/test_export_same_picture.py).
import { describe, expect, it } from "vitest";

import wire from "../../../tests/fixtures/wire/same_picture.json";
import { categoricalXAxis } from "./categoricalTicks";

const names = Array.from({ length: wire.lying_names.count }, (_, i) => `Name ${String(i).padStart(2, "0")}`);
const stepAt = (length: number, tick: number): { step: number; px?: number } => {
  const a = categoricalXAxis(names, 1, tick, false, length);
  const perUnit = length / (names.length + 1);
  return { step: Math.max(1, Math.ceil(a.space / perUnit - 1e-9)), px: "px" in a ? a.px : undefined };
};

describe("category names on a turned axis", () => {
  it("shrink the type before a name is dropped, with the export's line factor", () => {
    const r = stepAt(wire.lying_names.length, wire.lying_names.tick_size);
    expect(r.step).toBe(wire.lying_names.shown_step);
    expect(r.px).toBeLessThan(wire.lying_names.tick_size);
    expect(r.px).toBeCloseTo(wire.lying_names.length / wire.lying_names.span / wire.lying_names.line_factor, 5);
  });
  it("keep to the smallest type, then thin evenly", () => {
    const r = stepAt(200, 12);
    expect(r.px).toBeCloseTo(20 / 3, 5);
    expect(r.step).toBe(2); // 9.3 px a name over 5.5 px a category
  });
  it("leave an upright category axis as it was", () => {
    expect(categoricalXAxis(names, 1, 12).px).toBeUndefined();
    expect(categoricalXAxis(names, 1, 12, true).space).toBe(24);
  });
});
