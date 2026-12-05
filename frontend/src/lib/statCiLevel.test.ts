import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { sanitizeStatMarks } from "./plotviewSanitize";
import { ciWire } from "../components/Stage/statExportWire";
import { errorBarNote, errorBounds, errorHalfWidth, resolveStatMarks } from "./statMarks";

const FIX = JSON.parse(readFileSync(join(__dirname, "../../../tests/fixtures/wire/stat_ci_level.json"), "utf-8")) as {
  mean: number; se: number; cases: { level: number; t_table: number; bounds: [number, number] }[];
};

describe("CI level (wire fixture stat_ci_level.json)", () => {
  it.each(FIX.cases)("$level percent", (c) => {
    const half = errorHalfWidth("ci95", FIX.se, 8, undefined, c.level);
    expect(FIX.mean - half).toBeCloseTo(c.bounds[0], 8);
    expect(FIX.mean + half).toBeCloseTo(c.bounds[1], 8);
    expect(half / FIX.se).toBeCloseTo(c.t_table, 2); // the printed table
    // a level set on the marks wins over the backend's 95 % interval
    const b = { n: 8, mean: FIX.mean, sem: FIX.se, ciLo: 0, ciHi: 100 } as never;
    expect(errorBounds(b, "ci95", c.level)?.[0]).toBeCloseTo(c.bounds[0], 8);
    expect(errorBounds(b, "ci95")).toEqual([0, 100]);
  });
  it("is kept only inside 50..100, resolves only when not 95, names itself in the note, reaches the wire", () => {
    expect(sanitizeStatMarks({ ciLevel: 90 }).ciLevel).toBe(90);
    for (const v of [50, 100, 120, "90", NaN, null]) expect(sanitizeStatMarks({ ciLevel: v }).ciLevel).toBeUndefined();
    expect(resolveStatMarks("box", { ciLevel: 95 })).not.toHaveProperty("ciLevel");
    expect(resolveStatMarks("box", { ciLevel: 90 }).ciLevel).toBe(90);
    expect(errorBarNote("ci95", null, 90)).toBe("Error bars: 90% CI of the mean");
    expect(errorBarNote("ci95")).toBe("Error bars: 95% CI of the mean");
    expect(ciWire(resolveStatMarks("box", { errorBars: "ci95", ciLevel: 90 }))).toEqual({ ci_level: 90 });
    expect(ciWire(resolveStatMarks("box", { errorBars: "sd", ciLevel: 90 }))).toEqual({});
    expect(ciWire(resolveStatMarks("box", {}))).toEqual({});
  });
});
