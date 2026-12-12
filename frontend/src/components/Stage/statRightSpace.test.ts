// A box / violin draw with groups on a right-hand Y (F-967): what the map does to every statistic, what it refuses, and the
// request it posts (`tests/fixtures/wire/stat_right_axis.json`, which the backend test posts too).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { boxLayoutWire, canvasYDomain } from "./statExportDomain";
import { rightRefusal, withRightAxis } from "./statRightSpace";
import type { StatDrawData } from "./statRender";
import { boxStatsClient } from "../../lib/statstage";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/stat_right_axis.json"), "utf-8")) as { y_domain: [number, number]; right: { on: boolean[]; lim: [number, number]; title: string; step: number } };

const LEFT = [0.02, 0.03, 0.04, 0.05];
const R1 = [0.3, 0.4, 0.5, 0.6];
const R2 = [0.25, 0.45, 0.55, 0.65];
const stats = (label: string, v: number[]) => ({ ...boxStatsClient(v), label });
const boxDraw = (): StatDrawData => ({
  mode: "box", valueLabel: "v", groupLabel: "g",
  boxes: [stats("a", LEFT), stats("b", R1), stats("c", R2)],
  points: [LEFT, R1, R2].map((v, i) => ({ label: "abc"[i], points: v.map((value, rowIndex) => ({ value, rowIndex })) })),
}) as unknown as StatDrawData;
const violinDraw = (): StatDrawData => ({
  mode: "violin", valueLabel: "v", groupLabel: "g",
  violins: [LEFT, R1, R2].map((v, i) => ({ label: "abc"[i], x: [Math.min(...v), Math.max(...v)], density: [1, 1], quartiles: [v[1], v[2], v[3]] as [number, number, number], n: 4 })),
  boxes: [stats("a", LEFT), stats("b", R1), stats("c", R2)],
}) as unknown as StatDrawData;
const picks = { rightRange: FIX.right.lim, rightStep: FIX.right.step, rightTitle: FIX.right.title };

describe("withRightAxis", () => {
  it("maps the right-hand boxes onto the left span, keeps their true stats and fixes the window", () => {
    const d = withRightAxis(boxDraw(), [1, 2], { ...picks, rightRange: [0.2, 0.7] }) as Extract<StatDrawData, { mode: "box" }>;
    const [l0, l1] = d.view!.y!;
    expect(d.boxes[0]).toEqual((boxDraw() as Extract<StatDrawData, { mode: "box" }>).boxes[0]); // a left box is untouched
    // 0.2 -> the left span's bottom, 0.7 -> its top
    const k = (l1 - l0) / 0.5;
    expect(d.boxes[1].median).toBeCloseTo(l0 + (stats("b", R1).median - 0.2) * k);
    expect(d.boxes[1].iqr).toBeCloseTo(stats("b", R1).iqr * k);
    expect(d.points?.[1].points[0].value).toBeCloseTo(l0 + (0.3 - 0.2) * k);
    expect(d.points?.[1].points[0].rowIndex).toBe(0); // the row a point came from is not a value
    expect(d.right).toMatchObject({ idx: [1, 2], lim: [0.2, 0.7], title: FIX.right.title, step: FIX.right.step });
    expect(d.right?.trueBoxes[1].median).toBeCloseTo(stats("b", R1).median); // a readout reads the true units
    expect(d.right?.trueBoxes[0].median).toBeCloseTo(stats("a", LEFT).median);
  });
  it("autoscales each axis over its own columns when no range is typed", () => {
    const d = withRightAxis(boxDraw(), [1, 2], {}) as Extract<StatDrawData, { mode: "box" }>;
    const [r0, r1] = d.right!.lim;
    expect(r0).toBeLessThan(0.25);
    expect(r1).toBeGreaterThan(0.65);
    expect(r1).toBeLessThan(0.9); // not the left columns' extent, not the union
    expect(d.view!.y![1]).toBeLessThan(0.07);
  });
  it("maps a violin's kernel, quartiles, summary stats and points", () => {
    const d = withRightAxis(violinDraw(), [1, 2], { rightRange: [0.2, 0.7] }) as Extract<StatDrawData, { mode: "violin" }>;
    const [l0, l1] = d.view!.y!;
    const k = (l1 - l0) / 0.5;
    expect(d.violins[1].x[0]).toBeCloseTo(l0 + (0.3 - 0.2) * k);
    expect(d.violins[1].density).toEqual([1, 1]); // a width is not a value
    expect(d.violins[1].quartiles[1]).toBeCloseTo(l0 + (R1[2] - 0.2) * k);
    expect(d.boxes?.[2].mean).toBeCloseTo(l0 + (R2.reduce((a, b) => a + b) / 4 - 0.2) * k);
    expect(d.violins[0]).toEqual((violinDraw() as Extract<StatDrawData, { mode: "violin" }>).violins[0]);
  });
  it("does nothing without columns, and refuses what one axis cannot say", () => {
    const d = boxDraw();
    expect(withRightAxis(d, [], picks)).toBe(d);
    expect(withRightAxis(null, [1], picks)).toBeNull();
    const strip = { mode: "strip" } as unknown as StatDrawData;
    expect(withRightAxis(strip, [0], picks)).toBe(strip);
    const marked = { ...d, comparisons: { brackets: [{}], letters: [] } } as unknown as StatDrawData;
    expect(rightRefusal(marked)).toMatch(/significance marks/);
    expect(withRightAxis(marked, [1], picks)).toBe(marked);
    const logged = { ...d, axes: { y: { scale: "log", reversed: false, lim: null } } } as unknown as StatDrawData;
    expect(rightRefusal(logged)).toMatch(/linear/);
    expect(withRightAxis(logged, [1], picks)).toBe(logged);
    expect(rightRefusal(d)).toBeNull();
  });
  it("lets a typed left range win over the autoscale, and never maps twice", () => {
    const typed = { ...boxDraw(), axes: { y: { scale: "linear", reversed: false, lim: [0, 0.1] } } } as unknown as StatDrawData;
    const d = withRightAxis(typed, [1, 2], { rightRange: [0, 1] }) as Extract<StatDrawData, { mode: "box" }>;
    expect(d.view?.y).toEqual([0, 0.1]);
    expect(withRightAxis(d, [1, 2], { rightRange: [0, 1] })).toBe(d);
  });
});

describe("the request", () => {
  it("posts the groups on the right, their span and the left span, as the wire fixture says", () => {
    const d = withRightAxis(boxDraw(), [1, 2], { rightRange: FIX.right.lim, rightStep: FIX.right.step, rightTitle: FIX.right.title }) as StatDrawData;
    const wire = boxLayoutWire(d);
    expect(wire.box_layout?.right).toEqual(FIX.right);
    // the left span the backend maps onto is the window the canvas drew
    expect(canvasYDomain(d, null)).toEqual((d as Extract<StatDrawData, { mode: "box" }>).view?.y);
    expect(boxLayoutWire(boxDraw())).toEqual({}); // no right axis, no field: the request is what it always was
  });
  it("orders the flags on the exported axis, an empty slot off the right", () => {
    const d = withRightAxis(boxDraw(), [1, 2], picks) as Extract<StatDrawData, { mode: "box" }>;
    const slots = [{ group: 0, label: "a" }, { group: null, label: "gap" }, { group: 1, label: "b" }, { group: 2, label: "c" }];
    const wire = boxLayoutWire({ ...d, slots } as unknown as StatDrawData);
    expect(wire.box_layout?.right?.on).toEqual([false, false, true, true]);
  });
  it("carries the violin's layout too", () => {
    const d = withRightAxis(violinDraw(), [1], picks) as StatDrawData;
    expect(boxLayoutWire(d).box_layout?.right?.on).toEqual([false, true, false]);
  });
});
