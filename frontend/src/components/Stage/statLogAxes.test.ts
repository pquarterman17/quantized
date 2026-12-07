// A log value axis on the violin, histogram, CDF and Q-Q painters, a typed range and a reversal on the marginal and
// lollipop plots (`lib/statLogMask`, `lib/statAxisFields`). The server side is `tests/test_stat_log_values.py`.
import { describe, expect, it } from "vitest";

import { statAxisView, type StatAxisFields } from "../../lib/statAxisView";
import { qqGeometry } from "../../lib/statQQOpts";
import { withResolvedAxes } from "./statAxisPaint";
import { draw, type StatDrawData } from "./statRender";
import { scaleNote } from "./statScaleNote";

const NEUTRAL: StatAxisFields = {
  xLim: null, yLim: null, xScale: "linear", yScale: "linear", xStep: null, yStep: null, xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 },
  xReversed: false, xAxisLabel: "", yAxisLabel: "", axisLabelStyles: {}, showAxisBox: true,
};
interface Call { fn: string; args: unknown[] }
function paint(data: StatDrawData) {
  const calls: Call[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: 6 * s.length }) : (...args: unknown[]) => { calls.push({ fn: k, args }); }),
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400, dataset: {} } as unknown as HTMLElement, data);
  const text = calls.filter((c) => c.fn === "fillText").map((c) => ({ t: String(c.args[0]), x: Number(c.args[1]), y: Number(c.args[2]) }));
  return { calls, text, labels: text.map((p) => p.t) };
}
const grid = (n: number, lo: number, hi: number) => Array.from({ length: n }, (_, i) => Math.exp(Math.log(lo) + ((Math.log(hi) - Math.log(lo)) * i) / (n - 1)));

const VIOLIN: StatDrawData = {
  mode: "violin", valueLabel: "v", groupLabel: "g",
  violins: [{ label: "a", x: grid(40, 0.5, 400), density: grid(40, 0.5, 400).map((v) => Math.exp(-((Math.log(v) - 2.5) ** 2))), quartiles: [4, 12, 40], n: 30 }],
  boxes: [{ label: "a", q1: 4, median: 12, q3: 40, iqr: 36, whislo: 0.5, whishi: 400, mean: 20, n: 30, fliers: [] }],
};
const HIST: StatDrawData = { mode: "histogram", edges: [1, 3, 10, 30, 100], counts: [4, 9, 6, 2], density: false, valueLabel: "v" };
const CDF: StatDrawData = {
  mode: "cdf", labels: ["v"], columns: [[1, 4, 20, 90]], valueLabel: "v",
  wire: { y: "proportion", domain: [0.5, 200], y_max: 1, alpha: 0.05, fit: null, series: [{ n: 4, x: [1, 4, 20, 90], y: [0.25, 0.5, 0.75, 1] }] },
};
const QQ: StatDrawData = {
  mode: "qq", theo: [-1, 0, 1], obs: [1, 8, 150], slope: 1.9, intercept: 2.1, dist: "norm", valueLabel: "v", log: true,
};

describe("a log value axis on the distribution plots", () => {
  const cases: [string, StatDrawData, Partial<StatAxisFields>, "x" | "y"][] = [
    ["violin", VIOLIN, { yScale: "log" }, "y"],
    ["histogram", HIST, { xScale: "log" }, "x"],
    ["cdf", CDF, { xScale: "log" }, "x"],
    ["qq", QQ, { yScale: "log" }, "y"],
  ];
  it.each(cases)("%s: ticks at the powers of ten, equal ratios an equal distance apart", (mode, d, fields, axis) => {
    const axes = statAxisView({ ...NEUTRAL, ...fields }, mode as never)!;
    expect(axes[axis].scale).toBe("log");
    const { text } = paint({ ...d, axes });
    const pos = (t: string) => text.find((p) => p.t === t && (axis === "y" ? p.x < 120 : p.y > 300));
    if (process.env.DBG) console.log(mode, JSON.stringify(text));
    const [a, b, c] = ["1", "10", "100"].map((t) => pos(t));
    expect(a && b && c).toBeTruthy();
    const at = (p: NonNullable<typeof a>) => (axis === "y" ? p.y : p.x);
    expect(Math.abs(at(a!) - at(b!))).toBeCloseTo(Math.abs(at(b!) - at(c!)), 4);
    const dom = withResolvedAxes(axes, false)[axis].domain!;
    expect(dom[0]).toBeGreaterThan(0);
    expect(withResolvedAxes(axes, false)[axis].ticks).toEqual(expect.arrayContaining([1, 10, 100]));
  });
  it("only the value axis takes the scale: a histogram's count axis and a Q-Q plot's theoretical axis stay linear", () => {
    expect(statAxisView({ ...NEUTRAL, yScale: "log" }, "histogram")?.y.scale ?? "linear").toBe("linear");
    expect(statAxisView({ ...NEUTRAL, xScale: "log" }, "qq")?.x.scale ?? "linear").toBe("linear");
    expect(statAxisView({ ...NEUTRAL, xScale: "log" }, "qq", true)?.x.scale).toBe("log"); // sample on X
  });
  it("a Q-Q plot's log-normal line is straight on the log axis and always above zero", () => {
    const g = qqGeometry({ theo: [-1, 0, 1], obs: [1, 8, 60], slope: 1.9, intercept: 2.1, log: true });
    const [[t0, y0], [t1, y1]] = g.line;
    expect(y0).toBeGreaterThan(0);
    expect((Math.log(y1) - Math.log(y0)) / (t1 - t0)).toBeCloseTo(1.9, 9);
    expect(qqGeometry({ theo: [-1, 1], obs: [1, 60], slope: 1.9, intercept: -20 }).line[0][1]).toBeLessThan(0); // linear: below zero is possible
  });
  it("the violin's footnote counts the values a log axis left out; the plot paints without throwing", () => {
    const axes = statAxisView({ ...NEUTRAL, yScale: "log" }, "violin")!;
    const d = { ...VIOLIN, axes, logDropped: 3 } as StatDrawData;
    expect(() => paint(d)).not.toThrow();
    expect(scaleNote([d])).toBe("Log axis: 3 values are at or below zero and not drawn (left out of the density estimate).");
    expect(scaleNote([{ ...HIST, logRefused: "Log axis: nope." }])).toBe("Log axis: nope.");
  });
  it("a facet grid stamps one count: it is said once", () => {
    const panel = { ...CDF, logDropped: 2 } as StatDrawData;
    expect(scaleNote([panel, panel])).toBe("Log axis: 2 values are at or below zero and not drawn (left out of the curve).");
  });
});

describe("a typed range and a reversal on the marginal plot and the lollipop", () => {
  it("both are applied to the axes that hold values", () => {
    expect(statAxisView({ ...NEUTRAL, xLim: [1, 5], yLim: [2, 8], xReversed: true }, "marginal")).toMatchObject({ x: { lim: [1, 5], reversed: true }, y: { lim: [2, 8] } });
    expect(statAxisView({ ...NEUTRAL, yLim: [0, 9], xLim: [3, 4] }, "lollipop")).toMatchObject({ y: { lim: [0, 9] }, x: { lim: null } }); // X holds names
    expect(statAxisView({ ...NEUTRAL, yLim: [0, 9], xLim: [3, 4] }, "lollipop", true)).toMatchObject({ x: { lim: [3, 4] }, y: { lim: null } }); // lying down
  });
});
