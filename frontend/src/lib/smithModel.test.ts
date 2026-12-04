import { describe, expect, it } from "vitest";

import { smithModel, smithReadout } from "./smithModel";
import type { Dataset } from "./types";

function sheet(rows: [number, number][], extra: Partial<Dataset> = {}): Dataset {
  return { id: "s", name: "s.dat", data: { time: rows.map((_r, k) => (k + 1) * 100), values: rows, labels: ["R", "X"], units: ["ohm", "ohm"], metadata: {} }, ...extra } as Dataset;
}

describe("smithModel", () => {
  it("reads the first two numeric columns as R and X and divides by Z0", () => {
    const m = smithModel(sheet([[50, 50], [100, 0]]), null, {}, { kind: "smith" });
    expect(m.cols).toEqual([0, 1]);
    expect(m.points[0].gamma![0]).toBeCloseTo(0.2, 12);
    expect(m.points[1].gamma![0]).toBeCloseTo(1 / 3, 12);
    expect(m.name).toBe("R, X");
    expect(m.note).toBeNull();
  });
  it("the user's two columns win", () => {
    const d = sheet([[1, 2]]);
    d.data.values = [[1, 2, 3]];
    d.data.labels = ["A", "B", "C"];
    d.data.units = ["", "", ""];
    expect(smithModel(d, null, {}, { kind: "smith", cols: [2, 0] }).cols).toEqual([2, 0]);
  });
  it("R < 0 and |Gamma| > 1 are counted in one sentence and not drawn; the points around them do not join", () => {
    const m = smithModel(sheet([[50, 0], [-10, 0], [100, 0]]), null, {}, { kind: "smith" });
    expect(m.outside).toBe(1);
    expect(m.points.map((p) => p.gamma !== null)).toEqual([true, false, true]);
    const s = smithModel(sheet([[0.1, 0], [1.4, 0]]), null, {}, { kind: "smith", input: "s11" });
    expect(s.outside).toBe(1);
    expect(s.note).toBe(m.note);
  });
  it("an excluded row is left out, the note says so, and the readout names the TRUE worksheet row", () => {
    const m = smithModel(sheet([[50, 0], [100, 0], [50, 50]], { excludedRows: [0] }), null, {}, { kind: "smith" });
    expect(m.points).toHaveLength(2);
    expect(m.note).toMatch(/1 row left out/);
    expect(m.points[0].row).toBe(1);
    const t = smithReadout(m, m.points[1]);
    expect(t).toMatch(/^row 3: Z = 50 \+ j50 \u03a9 \(z = 1 \+ j1\), \u0393 = 0\.4472 \u2220 63\.43\u00b0, SWR = 2\.618/);
  });
  it("the readout of a match is Z = Z0, SWR 1; of a short, SWR infinite", () => {
    const m = smithModel(sheet([[50, 0], [0, 0]]), null, {}, { kind: "smith" });
    expect(smithReadout(m, m.points[0])).toContain("SWR = 1");
    expect(smithReadout(m, m.points[1])).toContain("SWR = \u221e");
  });
  it("every n-th drawn point is labelled from the X column", () => {
    const m = smithModel(sheet([[50, 0], [60, 0], [70, 0], [80, 0]]), null, {}, { kind: "smith", labelEvery: 2 });
    expect(m.points.map((p) => p.label)).toEqual(["100", "", "300", ""]);
  });
  it("one column, or none, says why", () => {
    const one = sheet([[1, 2]]);
    one.data.labels = ["A"];
    one.data.values = [[1]];
    expect(smithModel(one, null, {}, { kind: "smith" }).refusal).toMatch(/two numeric columns/);
  });
});
