// The canvas half of tests/fixtures/wire/scale_types.json (built by tests/test_axis_scale_types.py
// from the REAL matplotlib export): for each scale type an Origin import opens, the screen must put
// the low value at the left / bottom, space the ticks where the export did and print the same text.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import type { AxisExtrasContext } from "./axisBreakExtras";
import { applyAxisExtras } from "./axisExtras";
import type { AxisFormat } from "./axisFormat";
import { probForward, type ProbUnit } from "./axisScales";
import { reciprocalAxisSplits, reciprocalTransform, tickFormatter } from "./uplotOpts";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/scale_types.json");

interface Case {
  type: string;
  axis: "x" | "y";
  scale: "linear" | "log" | "reciprocal";
  fmt: AxisFormat;
  x: number[];
  y: number[];
  view: [number, number];
  lim: [number, number];
  ticks: number[];
  labels: string[];
  room: number;
  minor: number[];
  tickFractions: number[];
  endFractions: number[];
}
const cases = (JSON.parse(readFileSync(FIXTURE, "utf8")) as { cases: Case[] }).cases;

type Splits = (u: uPlot, i: number, min: number, max: number, incr: number, space: number) => number[];
type Values = (u: uPlot, splits: number[], i: number, space: number, incr: number) => (string | null)[];

/** The position uPlot gives a value along `[min, max]` for this scale (0 at min, 1 at max). */
function position(c: Case): (v: number) => number {
  const prob = c.fmt.prob as ProbUnit | undefined;
  const t = (v: number): number =>
    prob ? probForward(v, prob) : c.scale === "log" ? Math.log10(v) : c.scale === "reciprocal" ? reciprocalTransform(v) : v;
  const [lo, hi] = c.view;
  return (v) => (t(v) - t(lo)) / (t(hi) - t(lo));
}

/** The screen's own ticks and text for the axis under test. */
function screen(c: Case): { splits: number[]; labels: (string | number | null)[] } {
  const [lo, hi] = c.view;
  const u = { bbox: { width: c.room, height: c.room }, scales: { x: { ori: 0 }, y: { ori: 1 } } } as unknown as uPlot;
  if (c.scale === "reciprocal") {
    const splits = reciprocalAxisSplits(lo, hi);
    return { splits, labels: tickFormatter(c.fmt, "reciprocal")(u, splits, 0, 30, 1) };
  }
  const idx = c.axis === "x" ? 0 : 1;
  const plain: Values = (_u, splits) => splits.map((v) => String(v));
  const axes: uPlot.Axis[] = [{ scale: "x", values: plain, side: 2 }, { scale: "y", values: plain, side: 3 }];
  const ctx: AxisExtrasContext = {
    scales: { x: c.axis === "x" ? { range: c.view } : {}, y: c.axis === "y" ? { range: c.view } : {} },
    payload: { data: [c.x, c.y], series: [{ axis: 0 }] },
    typed: [c.axis === "x", c.axis === "y", false],
    steps: [null, null, null],
    scan: false,
    y2Own: false,
  };
  const auto: AxisFormat = { mode: "auto", digits: 2 };
  const fmts = c.axis === "x" ? [c.fmt, auto] : [auto, c.fmt];
  const scales = c.axis === "x" ? [c.scale, "linear"] : ["linear", c.scale];
  applyAxisExtras(axes, fmts, scales as ("linear" | "log")[], "#000", ctx);
  const splits = (axes[idx].splits as Splits)(u, idx, c.lim[0], c.lim[1], 1, 30);
  return { splits, labels: (axes[idx].values as Values)(u, splits, idx, 30, 1) };
}

const close = (got: readonly number[], want: readonly number[]) => {
  expect(got.length).toBe(want.length);
  got.forEach((v, i) => expect(Math.abs(v - want[i])).toBeLessThanOrEqual(5e-9 * Math.max(1, Math.abs(want[i]))));
};

describe("scale_types.json: the canvas draws what the export drew", () => {
  it.each(cases.map((c) => [`${c.type} on ${c.axis} over ${c.view.join("..")} on ${Math.round(c.room)} px`, c] as const))("%s", (_name, c) => {
    const pos = position(c);
    // direction and spacing: the low value at the left / bottom, ticks where the export put them
    close([c.view[0], c.view[1]].map(pos), [0, 1]);
    // the screen draws grid lines at the major ticks only: the export draws no minor ones either
    expect(c.minor).toEqual([]);
    const { splits, labels } = screen(c);
    close(splits, c.ticks);
    close(splits.map(pos), c.tickFractions.map((f) => f));
    expect(labels).toEqual(c.labels);
    close([Math.min(...c[c.axis]), Math.max(...c[c.axis])].map(pos), c.endFractions);
  });
});
