// The transparency of an Origin box page's outlier and extreme symbols (F-1160 to F-1162): seeded on the marks as `opacity`, put on the wire
// only where below 1, validated on load and painted with the canvas alpha (the export twin: `tests/test_io_origin_box_alpha.py`).

import { expect, it } from "vitest";

import { boxLookWire, cleanBoxLook } from "./boxLook";
import { boxLookSeed } from "./originStatMarks";
import { paintLookedBox } from "../components/Stage/statBoxLookPaint";
import type { BoxStat } from "./statstage";

const all = (m: { box?: { seriesLooks?: unknown } } | undefined): Record<string, unknown> | undefined => (m?.box?.seriesLooks as Record<string, Record<string, unknown>> | undefined)?.["*"];
const look = { fill: "#669999", alpha: 1, edge: "#000000", whisker: "#000000", median: "#000000", outliers: "#000000" };
const outlier = { shape: "circle", edge: "#dc1e1e", fill: "#dc1e1e", size: 12, opacity: 0.698 };
const extreme = { ...outlier, opacity: 0.4 };

it("seeds the opacity of both marks and puts it on the wire", () => {
  const seeded = all(boxLookSeed({ ...look, outlier_mark: outlier, extreme_mark: extreme }, undefined));
  expect(seeded?.outliers).toMatchObject({ opacity: 0.698 });
  const wire = boxLookWire(seeded as never, "#669999", true);
  expect(wire.outliers).toMatchObject({ opacity: 0.698 });
  expect(wire.extreme).toMatchObject({ opacity: 0.4 });
});

it("sends no opacity for an opaque mark, and validates it on load", () => {
  expect(boxLookWire({ outliers: { on: true, shape: "circle" } }, "#669999", true).outliers).not.toHaveProperty("opacity");
  expect(boxLookWire({ outliers: { on: true, opacity: 1 } }, "#669999", true).outliers).not.toHaveProperty("opacity");
  expect(cleanBoxLook({ outliers: { on: true, opacity: 0.5 } })?.outliers?.opacity).toBe(0.5);
  expect(cleanBoxLook({ outliers: { on: true, opacity: 1.5 } })?.outliers).not.toHaveProperty("opacity");
  expect(cleanBoxLook({ outliers: { on: true, opacity: "x" } })?.outliers).not.toHaveProperty("opacity");
});

it("paints a translucent mark with the canvas alpha and restores it", () => {
  const box: BoxStat = { label: "B", q1: 5, median: 7, q3: 9, iqr: 4, whislo: 3, whishi: 14.5, mean: 7.8, n: 42, fliers: [16, 21.5] };
  const alphaAtArc: number[] = [];
  const store: Record<string, unknown> = { globalAlpha: 1 };
  const stack: number[] = [];
  const ctx = new Proxy(store, {
    get: (t, k: string) => {
      if (k === "arc") return () => { alphaAtArc.push(t.globalAlpha as number); };
      if (k === "save") return () => { stack.push(t.globalAlpha as number); };
      if (k === "restore") return () => { t.globalAlpha = stack.pop() ?? 1; };
      return k in t ? t[k] : () => {};
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const circle = { on: true, shape: "circle", size: 5, opacity: 0.5 };
  paintLookedBox(ctx, box, 100, 20, (v) => 200 - v * 5, boxLookWire({ outliers: circle, extreme: { ...circle, opacity: 0.25 } }, "#669999", true), null, undefined);
  expect(alphaAtArc).toEqual([0.5, 0.25]); // 16 is a mild outlier, 21.5 is past the fence
  expect(store.globalAlpha).toBe(1);
});
