// F-1701: labels typed on single ticks reach the app's typed ticks, and leave with the page.
import { describe, expect, it } from "vitest";
import type { AxisFormat } from "./axisFormat";
import { normalizeCustomTicks } from "./axisFormatRead";
import { originDividePatch } from "./originTickDivide";
import { figureTickNames, originNamesFmt } from "./originTickNames";
import type { OriginFigure } from "./types";

const typed = { at: [0.002, 0.004], labels: ["0.5", "1.0"] };
const base = {} as AxisFormat;

describe("typed tick labels", () => {
  it("come from the figure, and a dataset's names win on the same axis", () => {
    const fig = { typed_ticks: { x: typed, y: typed }, tick_names: { x: ["a"] } } as unknown as OriginFigure;
    expect(figureTickNames(fig)).toEqual({ x: ["a"], y: typed });
  });

  it("are dropped by the next page, while a list the user wrote stays", () => {
    const applied = originNamesFmt(base, typed);
    expect(applied.custom).toEqual({ ...typed, origin: true });
    expect(originNamesFmt(applied, undefined).custom).toBeUndefined();
    const own = { ...base, custom: typed };
    expect(originNamesFmt(own, undefined)).toBe(own);
  });

  it("keep their marker through a saved workspace", () => {
    expect(normalizeCustomTicks({ ...typed, origin: true })).toEqual({ ...typed, origin: true });
  });

  it("never reach the right axis by inheritance", () => {
    const patch = originDividePatch({ xFmt: base, yFmt: base, y2Fmt: null }, { names: { y: typed } });
    expect(patch.yFmt.custom?.labels).toEqual(typed.labels);
    expect(patch.y2Fmt?.custom).toBeUndefined();
    expect(patch.y2Fmt).not.toBeNull();
  });
});
