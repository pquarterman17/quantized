// The Extreme-outlier symbol of an Origin box page (F-1012): seeded beside the outlier mark with its own size recorded as Origin's, put on the
// wire, and painted only on the values past 3 IQR of the box (the export twin: `tests/test_io_origin_box_extreme.py`).

import { describe, expect, it } from "vitest";

import { boxLookWire } from "./boxLook";
import { isExtremeOutlier } from "./boxExtreme";
import { boxLookSeed } from "./originStatMarks";
import { paintLookedBox } from "../components/Stage/statBoxLookPaint";
import type { BoxStat } from "./statstage";

const all = (m: { box?: { seriesLooks?: unknown } } | undefined): Record<string, unknown> | undefined => (m?.box?.seriesLooks as Record<string, Record<string, unknown>> | undefined)?.["*"];
const look = { fill: "#669999", alpha: 1, edge: "#000000", whisker: "#000000", median: "#000000", outliers: "#000000" };
const outlier = { shape: "diamond", edge: "#000000", fill: "#000000", size: 5 };
const extreme = { shape: "triangle", edge: "#dc1e1e", fill: "#dc1e1e", size: 12 };

it("puts the fence at 3 IQR from the nearer quartile, on both tails", () => {
  expect(isExtremeOutlier(5, 9, 20.5)).toBe(false);
  expect(isExtremeOutlier(5, 9, 21)).toBe(false); // on the fence is not beyond it
  expect(isExtremeOutlier(5, 9, 21.5)).toBe(true);
  expect(isExtremeOutlier(3, 7, -8.5)).toBe(false);
  expect(isExtremeOutlier(3, 7, -9.5)).toBe(true);
});

describe("boxLookSeed extreme mark", () => {
  it("seeds the extreme symbol and records its size as Origin's", () => {
    const got = all(boxLookSeed({ ...look, outlier_mark: outlier, extreme_mark: extreme }, undefined));
    expect(got?.extreme).toEqual({ on: true, ...extreme });
    expect(got?.originPt).toEqual({ outlierSize: 5, extremeSize: 12 });
  });
  it("seeds none where the importer proved none", () => {
    expect(all(boxLookSeed({ ...look, outlier_mark: outlier }, undefined))).not.toHaveProperty("extreme");
  });
  it("puts the extreme mark on the wire, with Origin's size until the user changes it", () => {
    const seeded = all(boxLookSeed({ ...look, outlier_mark: outlier, extreme_mark: extreme }, undefined)) as never;
    expect(boxLookWire(seeded, "#669999", true).extreme).toMatchObject({ shape: "triangle", size: 12, origin_pt: true });
    expect(boxLookWire({ ...(seeded as object), extreme: { on: true, ...extreme, size: 9 } } as never, "#669999", true).extreme).not.toHaveProperty("origin_pt");
    expect(boxLookWire({ outliers: { on: true, ...outlier } }, "#669999", true).extreme).toBeNull();
  });
});

describe("the painter", () => {
  const box: BoxStat = { label: "B", q1: 5, median: 7, q3: 9, iqr: 4, whislo: 3, whishi: 14.5, mean: 7.8, n: 42, fliers: [16, 20.5, 21.5] };
  function paint(w: ReturnType<typeof boxLookWire>) {
    const arcs: number[][] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === "arc" ? (...a: number[]) => { arcs.push(a); } : () => {}),
      set: (t, k: string, v) => { t[k] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    paintLookedBox(ctx, box, 100, 20, (v) => 200 - v * 5, w, null, undefined);
    return arcs;
  }
  it("draws the extreme symbol on the value past the fence only", () => {
    const circle = { on: true, shape: "circle", size: 5 };
    const sq = { on: true, shape: "square", size: 8 };
    expect(paint(boxLookWire({ outliers: circle, extreme: sq }, "#669999", true))).toHaveLength(2); // 16 and 20.5; 21.5 is a square
    expect(paint(boxLookWire({ outliers: circle }, "#669999", true))).toHaveLength(3); // no extreme symbol: all outliers alike
  });
});
