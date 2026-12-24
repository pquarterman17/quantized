// Overlays on a turned plot (an Origin horizontal bar graph): every overlay
// that places itself along X or Y lands where the turned plot shows that
// value. The REAL overlay plugins run through `orientPlugins` against a fake
// turned uPlot and a recording canvas that tracks the transform, so each
// assertion is in canvas pixels, as the user sees it.
import { beforeAll, describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { applyAxisExtras } from "./axisExtras";
import { regionDecorSettled } from "./regionDecorLoader";
import { annotationPlugin } from "./uplotAnnotations";
import { refLinePlugin } from "./uplotRegionShades";
import {
  colorScatterPlugin, errorBarsPlugin, errorSpansPlugin, regionShadePlugin,
} from "./uplotOverlays";
import type { AxisFormat } from "./types";
import { parseRichText } from "./richtext";
import { richLabelsPlugin } from "./uplotRichLabels";
import { tickHaloPlugins } from "./uplotTickHalo";
import { orientArgs, orientAxes, orientPlugins, orientTurnSettled, TURNED_TOOLS } from "./uplotOrient";
import { uprightView } from "./uplotTurn";
import { readoutPlugin } from "./uplotPointerTools";
import type { ColorScatterSpec } from "./colorscatter";

beforeAll(async () => {
  await regionDecorSettled; // shades and off-scale markers draw from this chunk
  await orientTurnSettled; // the upright view of a turned plot (lib/uplotTurn.ts)
});

// Turned plot: X 0..10 runs UP the canvas (x=0 at pixel 350, x=10 at 50);
// Y 0..100 runs across it (y=0 at pixel 100, y=100 at 500).
const LEFT = 100, TOP = 50, W = 400, H = 300;
const dx = (y: number) => LEFT + (y / 100) * W;
const dy = (x: number) => TOP + H - (x / 10) * H;

type M = [number, number, number, number, number, number];
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** A canvas that records what it draws in DEVICE pixels, with the transform. */
function recordingCtx() {
  let m: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  const props: [string, string][] = [];
  const segs: [number, number, number, number][] = [];
  const rects: [number, number, number, number][] = [];
  const points: [number, number][] = [];
  const texts: { s: string; at: [number, number]; upright: boolean; align: string; baseline: string }[] = [];
  let pen: [number, number] = [0, 0];
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const ctx = {
    font: "12px sans-serif", fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1, textAlign: "left", textBaseline: "alphabetic",
    save() { stack.push(m); props.push([this.textAlign, this.textBaseline]); },
    restore() { m = stack.pop() ?? m; [this.textAlign, this.textBaseline] = props.pop() ?? [this.textAlign, this.textBaseline]; },
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => void (m = mul(m, [a, b, c, d, e, f])),
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => void (m = [a, b, c, d, e, f]),
    translate: (x: number, y: number) => void (m = mul(m, [1, 0, 0, 1, x, y])),
    rotate: (t: number) => void (m = mul(m, [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0])),
    moveTo: (x: number, y: number) => void (pen = apply(m, x, y)),
    lineTo: (x: number, y: number) => {
      const p = apply(m, x, y);
      segs.push([r(pen[0]), r(pen[1]), r(p[0]), r(p[1])]);
      pen = p;
    },
    rect: (x: number, y: number, w: number, h: number) => {
      const [a, b] = apply(m, x, y);
      const [c, d] = apply(m, x + w, y + h);
      rects.push([r(Math.min(a, c)), r(Math.min(b, d)), r(Math.abs(c - a)), r(Math.abs(d - b))]);
    },
    fillRect(x: number, y: number, w: number, h: number) { this.rect(x, y, w, h); },
    arc: (x: number, y: number) => void points.push(apply(m, x, y).map(r) as [number, number]),
    fillText(s: string, x: number, y: number) {
      const upright = m[0] > 0 && m[3] > 0 && m[1] === 0 && m[2] === 0;
      texts.push({ s, at: apply(m, x, y).map(r) as [number, number], upright, align: this.textAlign, baseline: this.textBaseline });
    },
    measureText: (s: string) => ({ width: s.length * 6, actualBoundingBoxAscent: 9, actualBoundingBoxDescent: 3 }),
  };
  const noop = () => undefined;
  const proxied = new Proxy(ctx as Record<string, unknown>, {
    get: (t, p) => (p in t ? t[p as string] : noop),
    set: (t, p, v) => ((t[p as string] = v), true),
  });
  return { ctx: proxied as unknown as CanvasRenderingContext2D, segs, rects, points, texts };
}

function turnedPlot(data: (number | null)[][] = [[2, 5, 8], [20, 50, 80]]) {
  const rec = recordingCtx();
  const u = {
    ctx: rec.ctx,
    bbox: { left: LEFT, top: TOP, width: W, height: H },
    scales: { x: { ori: 1, min: 0, max: 10 }, y: { ori: 0, min: 0, max: 100 } },
    data,
    series: [{}, { scale: "y", show: true, stroke: () => "#f00" }],
    cursor: { idx: 1 },
    over: document.createElement("div"),
    root: document.createElement("div"),
    valToPos: (v: number, key: string, canvas?: boolean) =>
      key === "x" ? (canvas ? dy(v) : dy(v) - TOP) : (canvas ? dx(v) : dx(v) - LEFT),
    posToVal: (p: number, key: string, canvas?: boolean) =>
      key === "x" ? ((TOP + H - (canvas ? p : p + TOP)) / H) * 10 : (((canvas ? p : p + LEFT) - LEFT) / W) * 100,
  } as unknown as uPlot;
  return { u, rec };
}

const TURNED = [{ bars: "horizontal" as const }];
const draw = (plugin: uPlot.Plugin, u: uPlot) => {
  const [p] = orientPlugins([plugin], TURNED);
  for (const name of ["drawClear", "draw"] as const) {
    const hook = p.hooks[name];
    if (typeof hook === "function") (hook as (u: uPlot) => void)(u);
  }
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const undirected = ([a, b, c, d]: number[]) => (a < c || (a === c && b <= d) ? [a, b, c, d] : [c, d, a, b]);

describe("orientPlugins on a turned plot", () => {
  it("leaves the plugins of an upright plot untouched", () => {
    const plugins = [refLinePlugin([], "#000")];
    expect(orientPlugins(plugins, [{ bars: true }])).toBe(plugins);
  });

  it("an X reference line runs ACROSS the plot at its X, a Y line runs up it; labels upright", () => {
    const { u, rec } = turnedPlot();
    draw(refLinePlugin([
      { id: "a", axis: "x", value: 5, label: "x5" },
      { id: "b", axis: "y", value: 25, label: "y25" },
    ] as never, "#000"), u);
    expect(rec.segs.map(undirected)).toContainEqual([LEFT, dy(5), LEFT + W, dy(5)]); // across, at x = 5
    expect(rec.segs.map(undirected)).toContainEqual([dx(25), TOP, dx(25), TOP + H]); // up, at y = 25
    expect(rec.texts.map((t) => t.s)).toEqual(["x5", "y25"]);
    expect(rec.texts.every((t) => t.upright)).toBe(true);
  });

  it("an off-scale X line is marked inside the plot at the end its value is off, arrow turned", () => {
    for (const [value, arrow, nearTop] of [[14, "▴", true], [-3, "▾", false]] as const) {
      const { u, rec } = turnedPlot();
      draw(refLinePlugin([{ id: "a", axis: "x", value }] as never, "#000"), u);
      const t = rec.texts.find((x) => x.s.includes("off-scale"));
      expect(t?.s).toContain(arrow);
      expect(t!.upright).toBe(true);
      expect(Math.abs(t!.at[1] - (nearTop ? TOP : TOP + H))).toBeLessThan(8); // that end of X
      expect(t!.at[0]).toBeLessThan(LEFT + 8); // along the X axis, on the left
      expect(t!.align).toBe("left"); // so the label reads INTO the plot
      expect(t!.baseline).toBe(nearTop ? "top" : "bottom");
      expect(rec.segs.some((s) => near(s[1], dy(value)))).toBe(false); // no line off-scale
    }
  });

  it("a region shade covers its X band across the plot and its Y band up it", () => {
    const { u, rec } = turnedPlot();
    draw(regionShadePlugin([{ id: "s", x1: 2, x2: 4, y1: 10, y2: 30, fill: "#00ff00" }]), u);
    expect(rec.rects).toContainEqual([dx(10), dy(4), dx(30) - dx(10), dy(2) - dy(4)]);
  });

  it("error bars on a bar's value run along the value axis", () => {
    const { u, rec } = turnedPlot();
    draw(errorBarsPlugin(new Map([[1, [5, 5, 5]]]), "#000"), u);
    expect(rec.segs).toContainEqual([dx(15), dy(2), dx(25), dy(2)]); // 20 ± 5 at x = 2, horizontal
  });

  it("asymmetric Y spans run along the value axis and X spans up it", () => {
    const { u, rec } = turnedPlot();
    const spans = [
      { axis: "y" as const, plus: [6, null, null], minus: [2, null, null] },
      { axis: "x" as const, plus: [null, 1, null], minus: [null, 0.5, null] },
    ];
    draw(errorSpansPlugin(new Map([[1, spans]]), "#000"), u);
    const segs = rec.segs.map(undirected);
    expect(segs).toContainEqual([dx(18), dy(2), dx(26), dy(2)]); // 20 -2/+6 at x = 2
    expect(segs).toContainEqual([dx(50), dy(6), dx(50), dy(4.5)]); // x = 5 -0.5/+1 at y = 50
  });

  it("a colour-mapped series puts each point at (its value across, its X up)", () => {
    const { u, rec } = turnedPlot();
    const spec = { channel: 1, z: [0, 0.5, 1], colormap: "viridis", lo: 0, hi: 1 } as ColorScatterSpec;
    draw(colorScatterPlugin(new Map([[1, spec]])), u);
    const drawn = [...rec.points, ...rec.rects.map((q) => [q[0] + q[2] / 2, q[1] + q[3] / 2] as [number, number])];
    for (const [x, y] of [[2, 20], [5, 50], [8, 80]]) {
      expect(drawn.some(([px, py]) => Math.abs(px - dx(y)) < 1 && Math.abs(py - dy(x)) < 1)).toBe(true);
    }
  });

  it("an annotation's text is drawn upright next to its (X, Y) anchor", () => {
    const { u, rec } = turnedPlot();
    draw(annotationPlugin([{ id: "n", x: 5, y: 50, text: "Peak" }], "#000", "12px sans-serif"), u);
    const t = rec.texts.find((x) => x.s.includes("Peak"));
    expect(t).toBeDefined();
    expect(t!.upright).toBe(true);
    expect(Math.abs(t!.at[0] - dx(50))).toBeLessThan(60);
    expect(Math.abs(t!.at[1] - dy(5))).toBeLessThan(60);
  });

  it("an annotation near the top of a tall canvas is not culled: the bound is tested in canvas pixels, not in the view's frame", () => {
    // A 300 x 900 canvas: the upright view runs 900 px along its x, so an anchor at the top (X = 10, canvas y = 50) sits at view
    // x = 400, which is past the canvas WIDTH (300) although it is well inside the canvas.
    const { u, rec } = turnedPlot();
    (u.ctx as unknown as { canvas: { width: number; height: number } }).canvas = { width: 300, height: 900 };
    draw(annotationPlugin([{ id: "t", x: 10, y: 50, text: "Top" }, { id: "o", x: 5, y: 99, text: "Gone" }], "#000", "12px sans-serif"), u);
    expect(rec.texts.some((x) => x.s.includes("Top"))).toBe(true);
    expect(rec.points).toHaveLength(1); // the anchor at canvas x = 396 is off the 300 px canvas: culled, as before
    expect(rec.points[0][1]).toBeCloseTo(dy(10));
  });

  it("the cursor readout reads the data index, unchanged by the turn", () => {
    const { u } = turnedPlot();
    let got: unknown = null;
    const [p] = orientPlugins([readoutPlugin((r) => (got = r))], TURNED);
    (p.hooks.setCursor as (u: uPlot) => void)(u);
    expect(got).toMatchObject({ x: 5, rows: [{ label: "", y: 50 }] }); // (+ idx: the point labels read it)
  });
});

// F-1547: with X and Y exchanged the axes' own ticks, lines, titles and factor were drawn on the OTHER axis.
describe("the axes' own drawing on a turned plot (X up the left side, Y along the bottom)", () => {
  const FONT = ["12px Inter", 12];
  const withAxes = (fmts: (AxisFormat | null)[]) => {
    const { u, rec } = turnedPlot();
    const axes = [{ scale: "x", font: "12px Inter", ticks: { show: true, size: 10 } }, { scale: "y", font: "12px Inter", ticks: { show: true, size: 10 } }] as uPlot.Axis[];
    const plugin = applyAxisExtras(axes, fmts, ["linear", "linear"], "#000")!;
    const live = orientAxes(u.scales, axes, TURNED).axes.map((a, i) => ({ ...a, font: FONT, _splits: i ? [20, 60] : [2, 6], _values: i ? ["20", "60"] : ["2", "6"], _qzTexts: i ? ["20", "60"] : ["2", "6"], _lpos: i ? 400 : 40, labelGap: 0 }));
    Object.assign(u, { axes: live });
    return { u, rec, plugin };
  };
  const auto = { mode: "auto" as const, digits: 2 };

  it("inward ticks: X's off the left edge, Y's off the bottom edge", () => {
    const { u, rec, plugin } = withAxes([{ ...auto, ticks: "in" }, { ...auto, ticks: "in" }]);
    draw(plugin, u);
    expect(rec.segs).toEqual([
      [LEFT, dy(2), LEFT + 6, dy(2)], [LEFT, dy(6), LEFT + 6, dy(6)],
      [dx(20), TOP + H, dx(20), TOP + H - 6], [dx(60), TOP + H, dx(60), TOP + H - 6],
    ]);
  });

  it("an X line of its own, its opposite side and its colour stand left and right", () => {
    const { u, rec, plugin } = withAxes([{ ...auto, lines: { line: { show: true, color: "#ff0000" }, opposite: { line: true } } }, null]);
    draw(plugin, u);
    const lines = rec.segs.map(undirected);
    expect(lines).toContainEqual([LEFT, TOP, LEFT, TOP + H]);
    expect(lines).toContainEqual([LEFT + W, TOP, LEFT + W, TOP + H]);
    expect(lines).not.toContainEqual([LEFT, TOP + H, LEFT + W, TOP + H]);
  });

  it("an X axis that crosses at a Y value runs up the plot there", () => {
    const { u, rec, plugin } = withAxes([{ ...auto, cross: 40 }, null]);
    draw(plugin, u);
    expect(rec.segs.map(undirected)).toContainEqual([dx(40), TOP, dx(40), TOP + H]);
  });

  it("the factor: X's over the left axis, Y's under the right end of the bottom one", () => {
    const { u, rec, plugin } = withAxes([{ ...auto, divide: 10 }, { ...auto, divide: 100 }]);
    draw(plugin, u);
    const [x, y] = rec.texts;
    expect(x).toMatchObject({ s: "×10¹", at: [LEFT, TOP - 4], align: "left", baseline: "bottom", upright: true });
    expect(y).toMatchObject({ s: "×10²", align: "right", baseline: "top", upright: true });
    expect(y.at[0]).toBe(LEFT + W); // it ends at the frame's right end, so it stays on the canvas
    expect(y.at[1]).toBeGreaterThan(TOP + H + 15);
  });

  it("numbers with a colour of their own stand at their ticks", () => {
    const { u, rec, plugin } = withAxes([{ ...auto, lines: { labels: { color: "#ff0000" } } }, null]);
    draw(plugin, u);
    expect(rec.texts.map((t) => [t.s, t.at[1], t.align])).toEqual([["2", dy(2), "right"], ["6", dy(6), "right"]]);
    expect(rec.texts.every((t) => t.at[0] < LEFT)).toBe(true);
  });

  it("formatted titles: Y's under the bottom axis, X's up the left side, both centred", () => {
    const at = (key: "x" | "y") => {
      const { u, rec } = withAxes([auto, { ...auto, minor: 1 }]);
      draw(richLabelsPlugin({ x: null, y: null, y2: null, title: null, [key]: parseRichText("M_s").nodes }, { px: 12, family: "Inter", color: "#000" }, undefined, { [key]: true }), u);
      expect(rec.texts.length).toBeGreaterThan(0);
      return rec.texts.map((t) => t.at);
    };
    expect(at("y").every(([x, y]) => Math.abs(x - (LEFT + W / 2)) < 20 && y > TOP + H)).toBe(true);
    expect(at("x").every(([x, y]) => x < LEFT && Math.abs(y - (TOP + H / 2)) < 20)).toBe(true);
  });

  it("a number a big symbol covers is outlined where it stands", () => {
    const { u, rec } = withAxes([null, null].map(() => ({ ...auto, minor: 1 })));
    // a symbol on the left axis at X = 2, wider than the numbers may move
    Object.assign(u, { data: [[2], [0]], series: [{}, { scale: "y", show: true, points: { size: 60 } }] });
    const [plugin] = tickHaloPlugins([{ markerSize: 60 }]);
    draw(plugin, u);
    expect(rec.texts).toMatchObject([{ s: "2", align: "right" }]);
    expect(rec.texts[0].at[1]).toBe(dy(2));
  });
});

describe("uprightView", () => {
  it("shows X left to right and Y bottom to top over the turned size, both ways", () => {
    const { u } = turnedPlot();
    const v = uprightView(u);
    expect(v.bbox).toEqual({ left: LEFT, top: TOP, width: H, height: W });
    expect(v.valToPos(8, "x", true)).toBeGreaterThan(v.valToPos(2, "x", true));
    expect(v.valToPos(80, "y", true)).toBeLessThan(v.valToPos(20, "y", true));
    expect(v.posToVal(v.valToPos(7, "x", true), "x", true)).toBeCloseTo(7);
    expect(v.posToVal(v.valToPos(30, "y"), "y")).toBeCloseTo(30);
  });
});

describe("orientArgs (pointer tools on a turned plot)", () => {
  const args = { tool: "future-tool" as unknown as "measure", wheelZoom: true, annotationEdit: {}, shapeEdit: {}, shapeDraw: {}, onRefLineMove: () => {} };
  it("falls back to zoom, keeps wheel zoom and the reference-line drag, keeps annotation and shape editing and shape drawing (lib/turnedOverlayDrag.test.ts drives them)", () => {
    const out = orientArgs({ ...args, seriesStyles: TURNED }); // a tool the turned plot does not offer
    expect(out).toMatchObject({ tool: "zoom", wheelZoom: true, annotationEdit: {}, shapeEdit: {}, shapeDraw: {} });
    expect(out.onRefLineMove).toBe(args.onRefLineMove);
    for (const tool of [...TURNED_TOOLS, "pan", "measure", "stats", "integ", "fwhm", "qfit"] as const) expect(orientArgs({ ...args, tool, seriesStyles: TURNED }).tool).toBe(tool);
  });
  it("leaves an upright plot's args as they are", () => {
    const upright = { ...args, seriesStyles: [{ bars: true }] };
    expect(orientArgs(upright)).toBe(upright);
  });
});
