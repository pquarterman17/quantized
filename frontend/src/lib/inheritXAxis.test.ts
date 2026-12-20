// S18 A-3: a sheet derived along an IR spectrum's X lost its name, unit and high-to-low direction;
// an overlay of IR sheets ran low to high.
import { describe, expect, it } from "vitest";

import { inheritXAxis } from "./inheritXAxis";
import { assembleLinkedCurves } from "./linkedCurves";
import type { Dataset, DataStruct } from "./types";

const ir = (time: number[], meta: Record<string, unknown> = {}): DataStruct => ({
  time, values: time.map((t) => [t / 1000]), labels: ["Transmittance"], units: [""],
  metadata: { x_column_name: "Wavenumber", x_column_long: "Wavenumber", x_column_unit: "cm-1", technique: "spectroscopy", x_reversed: true, ...meta },
});
const out = (time: number[], meta: Record<string, unknown> = {}): DataStruct => ({
  time, values: time.map(() => [1]), labels: ["diff"], units: [""], metadata: meta,
});

describe("inheritXAxis", () => {
  it("gives a derived sheet its source's X name, unit, direction and technique", () => {
    const r = inheritXAxis(out([500, 1000, 3500]), [ir([500, 1000, 3500])]);
    expect(r.metadata).toMatchObject({ x_column_name: "Wavenumber", x_column_unit: "cm-1", x_reversed: true, technique: "spectroscopy" });
  });
  it("fills the name where the backend kept only the unit (Average)", () => {
    const r = inheritXAxis(out([500, 3500], { xUnit: "cm-1", x_column_unit: "cm-1" }), [ir([500, 3500]), ir([600, 3400])]);
    expect(r.metadata.x_column_name).toBe("Wavenumber");
    expect(r.metadata.x_reversed).toBe(true);
  });
  it("is reversed only when every source is", () => {
    const plain = ir([500, 3500], { x_reversed: undefined });
    expect(inheritXAxis(out([500, 3500]), [ir([500, 3500]), plain]).metadata.x_reversed).toBeUndefined();
  });
  it("leaves a result that names its own X, or whose X is not the source's, alone", () => {
    const named = out([0, 1, 2], { x_column_name: "Time", x_column_unit: "s" });
    expect(inheritXAxis(named, [ir([500, 3500])])).toBe(named);
    const freq = out([0, 0.1, 0.2]);
    expect(inheritXAxis(freq, [ir([500, 3500])])).toBe(freq);
  });
});

describe("an overlay's X direction", () => {
  const sheet = (id: string, meta: Record<string, unknown>): Dataset => ({ id, name: id, data: ir([500, 1000, 3500], meta) });
  const curves = (ids: string[]) => ids.map((id) => ({ datasetId: id, xKey: null, yKey: 0, label: id }));
  it("runs high to low when every source does", () => {
    const o = assembleLinkedCurves(curves(["a", "b"]), [sheet("a", {}), sheet("b", {})]);
    expect(o.metadata.x_reversed).toBe(true);
  });
  it("runs low to high when one source does not", () => {
    const o = assembleLinkedCurves(curves(["a", "b"]), [sheet("a", {}), sheet("b", { x_reversed: undefined })]);
    expect(o.metadata.x_reversed).toBeUndefined();
  });
});
