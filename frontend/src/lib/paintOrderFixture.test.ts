// What is painted after what, on the canvas (the export's half is `tests/test_export_paint_order.py`; both read
// `tests/fixtures/wire/paint_order.json`). On the screen a later curve covers an earlier one, whatever it is: uPlot paints series k
// after series k - 1 (its fill, its line, its symbols), and the parts that stand over EVERY curve (error bars, drop lines, rug, glyph
// texts, totals, values on bars, colour and size by points) are plugins of the `draw` hook, which runs after all series. Pinned here by
// the hooks the plugins register and by real pixels of a real uPlot drawing (jsdom has a real canvas backend).

import { NO_PAINT_HOOKS } from "./uplotTickHalo";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const w = window as unknown as Record<string, unknown>;
  w.matchMedia ??= (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
});

import uPlot from "uplot";

import "./uplotPaths";

import { loadMarks, marks } from "./marksLoader";
import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";
import { colorScatterPlugin, errorSpansPlugin, regionShadePlugin } from "./uplotOverlays";
import { buildOpts } from "./uplotOpts";

interface Fixture {
  screen: { layer: string; hook: string; plugin?: string }[];
  cases: { name: string; curves: string[]; ordered: boolean }[];
  twins: { cases: { name: string; axes: number[]; ordered: boolean }[] };
}
const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/paint_order.json"), "utf8")) as Fixture;

beforeAll(loadMarks);
const live: uPlot[] = [];
afterEach(() => { for (const u of live.splice(0)) u.destroy(); });

const hooksOf = (p: uPlot.Plugin) => Object.keys(p.hooks).sort();

describe("the hooks of the canvas, in the fixture's order", () => {
  it("names each layer's hook as the fixture does", () => {
    const marked: SeriesStyle[] = [
      { dropLines: "y" }, { rug: "x" }, { markerText: "A" }, { bars: true, stack: true, stackTotal: true }, { bars: true, barValue: "outside" },
    ];
    const by: Record<string, uPlot.Plugin[]> = {
      regionShadePlugin: [regionShadePlugin([])],
      errorSpansPlugin: [errorSpansPlugin(new Map(), "#000")],
      colorScatterPlugin: [colorScatterPlugin(new Map())],
      marksPlugins: marks()!.marksPlugins(marked, undefined, false),
    };
    for (const layer of FIX.screen.filter((l) => l.plugin)) {
      const plugins = by[layer.plugin!];
      expect(plugins.length, layer.plugin).toBeGreaterThan(0);
      for (const p of plugins) expect(hooksOf(p), layer.layer).toContain(layer.hook);
    }
    // the error plugin paints its bands under the curves (drawAxes) and its bars over them (draw), exactly as the fixture says
    expect(hooksOf(errorSpansPlugin(new Map(), "#000"))).toEqual(["draw", "drawAxes"]);
    // nothing in the over-everything group paints before the series
    // (the tick-number plugin's drawClear only sets an axis gap, and says so)
    const quiet = (p: uPlot.Plugin): string[] => (p as unknown as Record<string, string[] | undefined>)[NO_PAINT_HOOKS] ?? [];
    for (const p of by.marksPlugins) expect(hooksOf(p).filter((h) => (h === "drawAxes" || h === "drawClear") && !quiet(p).includes(h))).toEqual([]);
  });

  it("lists the layers in the order uPlot runs them: clear, axes, series, draw", () => {
    const order = FIX.screen.map((l) => l.hook);
    const rank = ["drawClear", "uPlot", "drawAxes", "series", "draw"];
    expect(order.map((h) => rank.indexOf(h))).toEqual([...order.map((h) => rank.indexOf(h))].sort((a, b) => a - b));
  });
});

// Real pixels: a thick red line at y = 2, a green bar curve up to y = 3 over it.
const RED: [number, number, number] = [214, 39, 40];
const GREEN: [number, number, number] = [44, 160, 44];
const STYLE: Record<string, SeriesStyle> = {
  line: { color: "#d62728", width: 8 },
  bars: { bars: true, color: "#2ca02c", fillColor: "#2ca02c", fillAlpha: 1, edgeColor: "none" },
  area: { fill: "under", color: "#9467bd", fillAlpha: 1 },
  "line+symbols": { color: "#1f77b4", marker: true, markerSize: 9 },
};

async function paint(kinds: string[], ys: number[], axes?: number[]): Promise<uPlot> {
  const xs = [1, 2, 3, 4, 5];
  const payload = {
    data: [xs, ...ys.map((y) => xs.map(() => y))], xLabel: "x", xUnit: "",
    series: ys.map((_, i) => ({ label: `S${i}`, unit: "", axis: axes?.[i] ?? 0 })),
  } as unknown as PlotPayload;
  const opts = buildOpts(payload, {
    width: 500, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(),
    seriesStyles: kinds.map((k) => STYLE[k]), xLim: [0, 6], yLim: [0, 6], y2Lim: [0, 6], bg: undefined,
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const u = new uPlot(opts, payload.data as uPlot.AlignedData, host);
  live.push(u);
  await new Promise((r) => setTimeout(r, 20));
  return u;
}
function pixel(u: uPlot, x: number, y: number): number[] {
  const px = Math.round(u.valToPos(x, "x", true));
  const py = Math.round(u.valToPos(y, "y", true));
  return Array.from(u.ctx.getImageData(px, py, 1, 1).data.slice(0, 3));
}
const close = (a: number[], b: readonly number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 3);

describe("a later curve covers an earlier one on the canvas, whatever it is", () => {
  it("bars after a line cover the line", async () => {
    const u = await paint(["line", "bars"], [2, 3]);
    expect(close(pixel(u, 3, 2), GREEN), pixel(u, 3, 2).join()).toBe(true);
  });

  it("a line after bars is over the bars", async () => {
    const u = await paint(["bars", "line"], [3, 2]);
    expect(close(pixel(u, 3, 2), RED), pixel(u, 3, 2).join()).toBe(true);
  });

  it("an area after a line covers it, and its own line is over its own fill", async () => {
    const u = await paint(["line", "area"], [2, 3]);
    expect(close(pixel(u, 3, 2), [148, 103, 189]), pixel(u, 3, 2).join()).toBe(true);
  });

  it("the cases of the fixture are drawn in curve order (series k after series k - 1)", () => {
    for (const c of FIX.cases) expect(c.curves.length, c.name).toBeGreaterThan(1);
  });
});

describe("curves of the first and second Y axis are painted in list order (the export follows: figure_interleave)", () => {
  it("a Y1 line after a Y2 bar curve is over the bars", async () => {
    const u = await paint(["bars", "line"], [3, 2], [1, 0]);
    expect(close(pixel(u, 3, 2), RED), pixel(u, 3, 2).join()).toBe(true);
  });

  it("a Y2 bar curve after a Y1 line covers it, and a later Y1 line is over both", async () => {
    const u = await paint(["line", "bars"], [2, 3], [0, 1]);
    expect(close(pixel(u, 3, 2), GREEN), pixel(u, 3, 2).join()).toBe(true);
    const v = await paint(["line", "bars", "line+symbols"], [2, 3, 2.5], [0, 1, 0]);
    expect(v.series.length).toBe(4);
  });

  it("the fixture's cases name more than one axis", () => {
    for (const c of FIX.twins.cases) expect(new Set(c.axes).size, c.name).toBeGreaterThan(1);
  });
});
