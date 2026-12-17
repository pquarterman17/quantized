// The data labels of an imported Origin Pareto page (F-1470): the saved look is validated, the painter writes each bar's value.
import { describe, expect, it, vi } from "vitest";
import { cleanBarValue } from "../../lib/statBarValueLook";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { drawParetoValues } from "./statParetoValues";

const LOOK = { position: "centre", ratio: 1, dx: 0, dy: 0 } as const;

describe("Pareto bar values", () => {
  it("keeps a proven look and drops a bad one", () => {
    expect(cleanBarValue(LOOK)).toEqual(LOOK);
    expect(cleanBarValue({ ...LOOK, position: "inside" })).toBeUndefined();
    expect(cleanBarValue({ ...LOOK, ratio: 40 })).toBeUndefined();
    expect(cleanDist2Extra({ paretoBarValue: LOOK, paretoBarValueColor: "#112233" })).toMatchObject({ paretoBarValue: LOOK, paretoBarValueColor: "#112233" });
    expect(cleanDist2Extra({ paretoBarValueColor: "#112233" })?.paretoBarValueColor).toBeUndefined();
  });

  it("writes each bar's value, centred", () => {
    const text: string[] = [];
    const ctx = { save: vi.fn(), restore: vi.fn(), measureText: () => ({ width: 10 }), fillText: (t: string) => text.push(t), font: "", fillStyle: "", textAlign: "", textBaseline: "" } as unknown as CanvasRenderingContext2D;
    const rect = { x: 0, y: 0, w: 400, h: 300 };
    drawParetoValues(ctx, rect, [{ cx: 100, base: 300, end: 100, value: 33 }, { cx: 200, base: 300, end: 200, value: 24 }], LOOK, "#000", 12);
    expect(text).toEqual(["33", "24"]);
  });
});
