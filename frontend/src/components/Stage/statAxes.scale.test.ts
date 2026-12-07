// Log axes on the Canvas painters (`statAxisPaint`, `statScaleNote`): ticks at the powers, a value at or below zero drawn
// nowhere and counted, a bar rising from the axis' lower end. Wire fixture: `tests/fixtures/wire/stat_axes.json`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { statAxisView, type StatAxisFields } from "../../lib/statAxisView";
import { withResolvedAxes } from "./statAxisPaint";
import { draw, type StatDrawData } from "./statRender";
import { scaleNote, undrawn } from "./statScaleNote";

const FIXTURE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/stat_axes.json"), "utf-8")) as {
  scale: { y: { domain: number[]; ticks: number[] } };
};
const NEUTRAL: StatAxisFields = {
  xLim: null, yLim: null, xScale: "linear", yScale: "linear", xStep: null, yStep: null, xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 },
  xReversed: false, xAxisLabel: "", yAxisLabel: "", axisLabelStyles: {}, showAxisBox: true,
};
const log = (extra: Partial<StatAxisFields> = {}) => statAxisView({ ...NEUTRAL, yScale: "log", ...extra }, "box")!;
const box = (label: string, q: [number, number, number], lo: number, hi: number, fliers: number[] = []) =>
  ({ label, q1: q[0], median: q[1], q3: q[2], iqr: q[2] - q[0], whislo: lo, whishi: hi, mean: q[1], n: 9, fliers });
const BOX: StatDrawData = {
  mode: "box", valueLabel: "v", groupLabel: "g",
  boxes: [box("a", [1, 3, 9], 0.4, 30), box("b", [10, 40, 100], 2, 250)],
};

interface Call { fn: string; args: unknown[] }
function paint(data: StatDrawData) {
  const calls: Call[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: 6 * s.length }) : (...args: unknown[]) => { calls.push({ fn: k, args }); }),
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400, dataset: {} } as unknown as HTMLElement, data);
  return { calls, labels: calls.filter((c) => c.fn === "fillText").map((c) => String(c.args[0])), ys: calls.filter((c) => c.fn === "fillText").map((c) => ({ t: String(c.args[0]), y: Number(c.args[2]) })) };
}

describe("a log value axis", () => {
  it("ticks at the powers of ten inside the domain it drew, and tells the export (the wire fixture's numbers)", () => {
    const axes = log();
    const { labels } = paint({ ...BOX, axes });
    expect(labels).toEqual(expect.arrayContaining(["1", "10", "100"]));
    expect(withResolvedAxes(axes, false).y).toMatchObject(FIXTURE.scale.y);
  });
  it("places a value by its logarithm: equal ratios are equal distances", () => {
    const { ys } = paint({ ...BOX, axes: log() });
    const y = (t: string) => ys.find((p) => p.t === t)!.y;
    expect(y("1") - y("10")).toBeCloseTo(y("10") - y("100"), 6);
  });
  it("draws a value at or below zero nowhere, and counts it in the note", () => {
    const withZero: StatDrawData = { ...BOX, boxes: [box("a", [1, 3, 9], 0, 30, [-2, 50]), box("b", [-1, 40, 100], 2, 250)] };
    const axes = log({ yScale: "log" });
    expect(() => paint({ ...withZero, axes })).not.toThrow();
    expect(undrawn({ ...withZero, axes })).toEqual({ ends: 1, points: 1, boxes: 1 }); // a whisker end, a flier, a box
    expect(scaleNote([{ ...withZero, axes }])).toBe("Log axis: 3 values are at or below zero and not drawn (1 box, 1 whisker end, 1 point).");
    expect(scaleNote([{ ...BOX, axes }])).toBeNull();
    expect(scaleNote([{ ...withZero, axes: statAxisView(NEUTRAL, "box") }])).toBeNull(); // a linear axis leaves nothing out
  });
  it("a typed end at or below zero is ignored on a log axis, and a typed range is kept above it", () => {
    const axes = log({ yLim: [0, 50] });
    paint({ ...BOX, axes });
    const dom = withResolvedAxes(axes, false).y.domain as [number, number];
    expect(dom[1]).toBe(50);
    expect(dom[0]).toBeGreaterThan(0);
  });
  it("the natural log and the base-two log put their majors at powers of e and 2", () => {
    const ln = log({ yFmt: { mode: "auto", digits: 2, base: "e" } });
    expect(ln.y.scale).toBe("ln");
    paint({ ...BOX, axes: ln });
    expect(withResolvedAxes(ln, false).y.ticks?.every((t) => Math.abs(Math.log(t) - Math.round(Math.log(t))) < 1e-9)).toBe(true);
    const two = log({ yFmt: { mode: "auto", digits: 2, base: "2" } });
    expect(two.y.scale).toBe("log2");
    paint({ ...BOX, axes: two });
    expect(withResolvedAxes(two, false).y.ticks?.every((t) => Math.abs(Math.log2(t) - Math.round(Math.log2(t))) < 1e-9)).toBe(true);
  });
  it("an untouched plot is not on a log axis", () => {
    expect(statAxisView(NEUTRAL, "box")).toBeNull();
    expect(statAxisView({ ...NEUTRAL, yScale: "log" }, "violin")?.y.scale).toBe("log"); // statLogAxes.test.ts paints the others
    expect(statAxisView({ ...NEUTRAL, yScale: "log" }, "histogram")?.y.scale ?? "linear").toBe("linear"); // its count axis starts at zero
    expect(statAxisView({ ...NEUTRAL, yScale: "log" }, "pareto")?.y.scale ?? "linear").toBe("linear");
  });
});
