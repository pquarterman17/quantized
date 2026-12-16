// The painters apply the page's axis settings (`statAxisPaint`, `statAxisDraw`) to a real box draw on a recording canvas:
// the labels, their places, the frame, the title. With none set the call log is the one a draw without `axes` makes.
import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { statAxisView, type StatAxisFields } from "../../lib/statAxisView";

const FIXTURE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/stat_axes.json"), "utf-8")) as { resolved: { yLim: [number, number]; y: { domain: number[]; ticks: number[] } } };
import { GRID_DASH } from "../../lib/axisStyleExtras";
import { GRID_DASHES } from "../overlays/figuredialogs/AxisLinesTab";
import { drawUncaptionedTitles } from "./statAxisDraw";
import { paintWithAxes, withResolvedAxes } from "./statAxisPaint";
import { draw, type StatDrawData } from "./statRender";

const NEUTRAL: StatAxisFields = {
  xLim: null, yLim: null, xScale: "linear", yScale: "linear", xStep: null, yStep: null, xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 },
  xReversed: false, xAxisLabel: "", yAxisLabel: "", axisLabelStyles: {}, showAxisBox: true,
};
const box = (label: string, q: [number, number, number], lo: number, hi: number) =>
  ({ label, q1: q[0], median: q[1], q3: q[2], iqr: q[2] - q[0], whislo: lo, whishi: hi, mean: q[1], n: 9, fliers: [] });
const BOX: StatDrawData = { mode: "box", boxes: [box("a", [3, 5, 7], 1, 9), box("b", [4, 6, 8], 2, 10)], valueLabel: "value", groupLabel: "group" };

interface Call { fn: string; args: unknown[] }
/** Paint `data` on a canvas that records every call, and the text it draws with its position. */
function paint(data: StatDrawData) {
  const calls: Call[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: 6 * s.length }) : (...args: unknown[]) => { calls.push({ fn: k, args: k === "fillText" ? [...args, t.font] : args }); }),
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  const canvas = { getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement;
  draw(canvas, { clientWidth: 600, clientHeight: 400, dataset: {} } as unknown as HTMLElement, data);
  const texts = calls.filter((c) => c.fn === "fillText").map((c) => ({ text: String(c.args[0]), y: Number(c.args[2]) }));
  return { calls, texts, fonts: calls.filter((c) => c.fn === "fillText").map((c) => ({ text: String(c.args[0]), font: String(c.args[3]) })), log: JSON.stringify(calls) };
}
const view = (f: Partial<StatAxisFields>, mode = "box" as const) => statAxisView({ ...NEUTRAL, ...f }, mode);

describe("the painters with the page's axis settings", () => {
  it("draw exactly what they drew before when nothing is set", () => {
    const before = paint(BOX).log;
    expect(paint({ ...BOX, axes: null }).log).toBe(before);
    expect(paint({ ...BOX, axes: view({}) }).log).toBe(before);
  });

  it("a typed range, step and prefix set the ticks and their labels; titles replace the plot's own", () => {
    const axes = view({ yLim: [0, 20], yStep: 5, yFmt: { mode: "auto", digits: 2, prefix: "$" }, yAxisLabel: "Signal", xAxisLabel: "Sample" });
    const { texts } = paint({ ...BOX, axes });
    const names = texts.map((t) => t.text);
    expect(names).toEqual(expect.arrayContaining(["$0", "$5", "$10", "$15", "$20", "Signal", "Sample"]));
    expect(names).not.toContain("value");
    expect(names).not.toContain("group");
  });

  it("a reversed axis puts the low end on top", () => {
    const up = paint({ ...BOX, axes: view({ yLim: [0, 20], yStep: 10 }) }).texts;
    const down = paint({ ...BOX, axes: view({ yLim: [0, 20], yStep: 10, yFmt: { mode: "auto", digits: 2, reverse: true } }) }).texts;
    const y = (ts: typeof up, s: string) => ts.find((t) => t.text === s)!.y;
    expect(y(up, "0")).toBeGreaterThan(y(up, "20"));
    expect(y(down, "0")).toBeLessThan(y(down, "20"));
  });

  it("a fixed number format and the minor ticks apply; a typed grid draws under the marks", () => {
    const axes = view({ yLim: [0, 4], yStep: 2, yFmt: { mode: "fixed", digits: 1, minor: 1, grid: { major: true, minor: true, dash: "dash" } } });
    const { calls, texts } = paint({ ...BOX, axes });
    expect(texts.map((t) => t.text)).toEqual(expect.arrayContaining(["0.0", "2.0", "4.0"]));
    expect(calls.some((c) => c.fn === "setLineDash" && JSON.stringify(c.args[0]) === JSON.stringify(GRID_DASH.dash))).toBe(true);
  });

  it("every grid dash the popup offers draws a broken line on a statistics canvas, and solid draws a whole one", () => {
    const dashes = (kind: string) => {
      const axes = view({ yLim: [0, 4], yStep: 2, yFmt: { mode: "auto", digits: 2, grid: { major: true, minor: false, dash: kind as never } } });
      const dash = paint({ ...BOX, axes }).calls.filter((c) => c.fn === "setLineDash").map((c) => c.args[0] as number[]);
      return dash.filter((d) => d.length > 0);
    };
    for (const kind of GRID_DASHES) expect(dashes(kind).length, kind).toBeGreaterThan(0);
    expect(dashes("solid")).toEqual([]);
  });

  it("the open frame draws the left and bottom lines only", () => {
    const closed = paint(BOX).calls.filter((c) => c.fn === "strokeRect").length;
    const open = paint({ ...BOX, axes: view({ showAxisBox: false }) }).calls.filter((c) => c.fn === "strokeRect").length;
    expect(open).toBe(closed - 1); // the one frame rectangle is gone, the boxes stay
  });

  it("an imported page's frame is drawn on the sides Origin draws, and the tick marks go with a hidden axis line (F-1260)", () => {
    const sides = (frameSides: StatAxisFields["frameSides"]) => {
      const calls = paint({ ...BOX, axes: view({ frameSides }) }).calls;
      const frameAt = calls.findIndex((c) => c.fn === "beginPath");
      const lines = calls.slice(frameAt).filter((c) => c.fn === "moveTo" || c.fn === "lineTo").map((c) => c.args as number[]);
      return { rect: calls.filter((c) => c.fn === "strokeRect").length, first: lines.slice(0, 4), calls };
    };
    const full = paint(BOX).calls;
    expect(sides(["left"]).rect).toBe(full.filter((c) => c.fn === "strokeRect").length - 1); // the frame rectangle is gone
    const [m, l] = sides(["left"]).first; // one vertical line at the plot's left edge, nothing else
    expect(m[0]).toBe(l[0]);
    expect(m[1]).not.toBe(l[1]);
    const lineCount = (cs: Call[]) => cs.filter((c) => c.fn === "lineTo").length;
    expect(lineCount(sides(["left"]).calls)).toBeLessThan(lineCount(sides(["bottom", "left"]).calls)); // a hidden bottom: its tick marks stay off
  });

  it("a typed tick-label and title size make the text that size", () => {
    const axes = view({ yFmt: { mode: "auto", digits: 2, size: 18 }, axisLabelStyles: { y: { size: 26 } }, yAxisLabel: "Signal" })!;
    expect(axes).toMatchObject({ tickPx: 24, titlePx: 26 });
    const { fonts } = paint({ ...BOX, axes });
    expect(fonts.find((f) => f.text === "Signal")?.font).toContain("26px");
    expect(fonts.find((f) => f.text === "6")?.font).toContain("24px");
  });

  it("a plot whose painter draws no caption of its own gets the typed one (group axis of a paired plot, rows of a ridgeline)", () => {
    const axes = view({ xAxisLabel: "Condition", yAxisLabel: "Rows" })!;
    const rect = { x: 60, y: 20, w: 400, h: 300 };
    const texts = (mode: string, horizontal = false) => {
      const out: string[] = [];
      const ctx = new Proxy({ font: "" } as Record<string, unknown>, {
        get: (t, k: string) => (k in t ? t[k] : k === "fillText" ? (s: string) => out.push(s) : () => undefined),
        set: (t, k: string, v) => ((t[k] = v), true),
      });
      paintWithAxes(axes, () => drawUncaptionedTitles(ctx as unknown as CanvasRenderingContext2D, rect, mode, horizontal, "#fff"));
      return out;
    };
    expect(texts("paired")).toEqual(["Condition"]);
    expect(texts("sideviolin")).toEqual(["Condition"]);
    expect(texts("lollipop")).toEqual(["Condition"]);
    expect(texts("lollipop", true)).toEqual(["Rows"]);
    expect(texts("ridgeline")).toEqual(["Rows"]);
    expect(texts("box")).toEqual([]); // captioned by the shared drawers
    expect(texts("histogram")).toEqual([]);
  });

  it("a painted plot with settings tells the export the axis it drew; one without settings tells nothing", () => {
    const axes = view({ yLim: FIXTURE.resolved.yLim })!;
    paint({ ...BOX, axes });
    expect(withResolvedAxes(axes, false).y).toMatchObject(FIXTURE.resolved.y); // the wire fixture's numbers, as the figure gets them
    expect(withResolvedAxes(axes, true)).toBe(axes); // a facet grid (one view, several panels) sends none
    const typedStep = view({ yLim: [0, 16], yStep: 4 })!;
    paint({ ...BOX, axes: typedStep });
    expect(withResolvedAxes(typedStep, false).y).toMatchObject({ domain: [0, 16], ticks: [0, 4, 8, 12, 16] });
    const never = view({ yFmt: { mode: "auto", digits: 2, minor: 1 } })!; // an unpainted view carries no resolved axes
    expect(withResolvedAxes(never, false)).toBe(never);
  });
});
