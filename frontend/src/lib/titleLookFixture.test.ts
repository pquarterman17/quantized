// The title look (family, colour, angle, "Show title", the plot title's alignment and offset), screen == export, pinned as a
// SHARED wire fixture (`tests/fixtures/wire/title_look.json`). Each case states what every title looks like on the canvas, read
// back out of the REAL plugin `buildOpts` registers (drawn against a stub uPlot); the request half asserts the exact request the
// Stage sends says the same; the backend half (`tests/test_export_title_look.py`) asserts matplotlib draws it.
//
// Regenerate only after a DELIBERATE rule change:
//   TITLE_LOOK_FIXTURE_WRITE=1 npx vitest run src/lib/titleLookFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type uPlot from "uplot";
import { describe, expect, it, vi } from "vitest";

import type { FigureSpec } from "./api/figures";
import type { StoreGet } from "./exportActive";
import { createFigureDocument } from "./figureDocument";
import { buildStageFigureSpec } from "./figureSpecStage";
import { buildColumns, effectiveChannels } from "./plotdata";
import { defaultPlotView, type PlotView } from "./plotview";
import type { AxisKey, Dataset } from "./types";
import { buildOpts } from "./uplotOpts";
import type * as RichLabels from "./uplotRichLabels";

const made: { args: Parameters<typeof RichLabels.richLabelsPlugin>; real: typeof RichLabels.richLabelsPlugin }[] = [];
vi.mock("./uplotRichLabels", async (importOriginal) => {
  const mod = await importOriginal<typeof RichLabels>();
  return {
    ...mod,
    richLabelsPlugin: (...args: Parameters<typeof mod.richLabelsPlugin>) => {
      made.push({ args, real: mod.richLabelsPlugin });
      return mod.richLabelsPlugin(...args);
    },
  };
});

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "title_look.json");

const DS: Dataset = {
  id: "d1",
  name: "look.csv",
  data: { time: [0, 1, 2, 3], values: [[1, 50], [2, 60], [3, 55], [4, 70]], labels: ["M", "T"], units: ["emu", "K"], metadata: {} },
};

interface Drawn {
  /** No title at all: the band is given back to the plot. */
  hidden: boolean;
  family: string | null;
  color: string | null;
  /** Degrees counter-clockwise, 0 to 359. */
  rot: number;
}
/** One run of a title with spans, as the canvas draws it: its text, ink (null = the title's own), size in points (null = the title's) and underline. */
interface DrawnRun { text: string; color: string | null; pt: number | null; u: boolean }
interface PlotTitle { family: string | null; color: string | null; align: "left" | "center" | "right"; offset: [number, number] }
interface Case {
  name: string;
  view: Partial<PlotView>;
  title?: string;
  drawn: Partial<Record<AxisKey, Drawn>>;
  plotTitle?: PlotTitle;
  /** The X title's runs, left to right. */
  runs?: DrawnRun[];
  /** The plot title's runs, left to right (its DOM element's text and spans). */
  titleRuns?: DrawnRun[];
}

const SERIF = "DejaVu Serif";
const FLAT: Drawn = { hidden: false, family: null, color: null, rot: 0 };
const CASES: Case[] = [
  {
    name: "a turned, coloured serif X title and a flat Y title",
    view: { yKeys: [0], axisLabelStyles: { x: { look: { family: SERIF, color: "#cc0000", rot: 30 } }, y: { look: { rot: 0 } } } },
    drawn: { x: { hidden: false, family: SERIF, color: "#cc0000", rot: 30 }, y: { ...FLAT, rot: 0 } },
  },
  {
    name: "Show title off for X and Y: nothing drawn, the old mark kept",
    view: { yKeys: [0], xAxisLabel: " ", yAxisLabel: " ", axisLabelStyles: { x: { look: { hide: true } }, y: { look: { hide: true } } } },
    drawn: { x: { ...FLAT, hidden: true }, y: { ...FLAT, hidden: true, rot: 90 } },
  },
  {
    name: "the right axis title turned to 90 degrees and coloured",
    view: { yKeys: [0, 1], y2Keys: [1], axisLabelStyles: { y2: { bold: true, look: { rot: 90, color: "#0055aa" } } } },
    drawn: { y2: { hidden: false, family: null, color: "#0055aa", rot: 90 } },
  },
  {
    name: "the plot title left-aligned and dragged, in a serif face and a colour",
    view: { yKeys: [0], plotTitle: "My plot", titleFont: { size: 20, bold: true, look: { family: SERIF, color: "#116611", al: "l", dx: 12, dy: -4 } } },
    title: "My plot",
    drawn: {},
    plotTitle: { family: SERIF, color: "#116611", align: "left", offset: [12, -4] },
  },
  {
    name: "an X title with a red run, a larger run and an underlined run",
    view: {
      yKeys: [0], xAxisLabel: "Field (T) now",
      axisLabelStyles: { x: { look: { rich: "<color=#cc0000>Field</color> <size=20>(T)</size> <u>now</u>" } } },
    },
    drawn: {},
    runs: [
      { text: "Field", color: "#cc0000", pt: null, u: false },
      { text: " ", color: null, pt: null, u: false },
      { text: "(T)", color: null, pt: 20, u: false },
      { text: " ", color: null, pt: null, u: false },
      { text: "now", color: null, pt: null, u: true },
    ],
  },
  {
    name: "the plot title with a red run and an underlined run",
    view: { yKeys: [0], plotTitle: "Loop at 5 K now", titleFont: { look: { rich: "<color=#cc0000>Loop</color> at 5 K <u>now</u>" } } },
    title: "Loop at 5 K now",
    drawn: {},
    plotTitle: { family: null, color: null, align: "center", offset: [0, 0] },
    titleRuns: [
      { text: "Loop", color: "#cc0000", pt: null, u: false },
      { text: " at 5 K ", color: null, pt: null, u: false },
      { text: "now", color: null, pt: null, u: true },
    ],
  },
];

const viewOf = (c: Case): PlotView => ({ ...defaultPlotView(), ...c.view });

interface Call { text: string; font: string; fill: string; angle: number; u: boolean }

function drawAll(plugin: uPlot.Plugin, root: HTMLElement): Call[] {
  const ops: string[] = [];
  const calls: Call[] = [];
  const ctx = {
    font: "", fillStyle: "", textAlign: "start", textBaseline: "alphabetic",
    save: () => ops.push("save"),
    restore: () => ops.push("restore"),
    translate: () => ops.push("translate"),
    rotate: (r: number) => ops.push(`rotate ${r}`),
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, stroke: () => { if (calls.length) calls[calls.length - 1].u = true; }, // a run's rule is stroked right after its text strokeStyle: "", lineWidth: 1,
    fillText: (text: string) => {
      const save = ops.lastIndexOf("save");
      const rot = ops.slice(save).filter((o) => o.startsWith("rotate")).map((o) => Number(o.split(" ")[1]));
      calls.push({ text, font: ctx.font, fill: String(ctx.fillStyle), angle: rot.reduce((a, b) => a + b, 0), u: false });
    },
    measureText: (text: string) => ({ width: text.length * 8 }) as TextMetrics,
  };
  const axes = [{ side: 2, _lpos: 430, labelGap: 0 }, { side: 3, _lpos: 12, labelGap: 0 }, { side: 1, _lpos: 590, labelGap: 0 }];
  const u = { ctx, axes, bbox: { left: 40, top: 10, width: 500, height: 300 }, width: 600, root };
  (plugin.hooks.init as (u: uPlot) => void)?.(u as unknown as uPlot);
  (plugin.hooks.draw as (u: uPlot) => void)(u as unknown as uPlot);
  return calls;
}

function canvas(c: Case, X_TITLE: string): { axes: Partial<Record<AxisKey, Drawn>>; title: PlotTitle | undefined; runs?: DrawnRun[]; titleRuns?: DrawnRun[] } {
  const view = viewOf(c);
  const channels = effectiveChannels(DS.data, view.yKeys, view.xKey, undefined, view.seriesOrder);
  const payload = buildColumns(DS.data, view.y2Keys, view.xKey, channels);
  made.length = 0;
  const edit = { offsets: view.axisLabelOffsets, styles: view.axisLabelStyles, interactive: false, onMove: () => {}, onReset: () => {}, onContextMenu: () => {} };
  buildOpts(payload, {
    width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "cursor", onReadout: () => {}, plotted: channels,
    axisLabelEdit: edit, fontSize: 12, xAxisLabel: view.xAxisLabel, yAxisLabel: view.yAxisLabel, title: view.plotTitle, titleFont: view.titleFont,
  });
  const { args, real } = made[made.length - 1];
  const [asts, style, , drawnFlags] = args;
  const root = document.createElement("div");
  const el = document.createElement("div");
  el.className = "u-title";
  el.textContent = view.plotTitle; // uPlot writes the plain title here; the plugin swaps the runs in
  root.appendChild(el);
  const plugin = real(asts, style, edit, drawnFlags);
  const calls = drawAll(plugin, root);
  const bands = (plugin as unknown as { opts: (u: unknown, o: uPlot.Options) => uPlot.Options }).opts(
    {}, { axes: [{ label: "x", labelSize: 30 }, { label: "y", labelSize: 30 }, { label: "y2", labelSize: 30 }] } as unknown as uPlot.Options,
  );
  const names: [AxisKey, string][] = [["x", X_TITLE], ["y", "M (emu)"], ["y2", "T (K)"]];
  const axes: Partial<Record<AxisKey, Drawn>> = {};
  names.forEach(([key, text], i) => {
    if (!view.y2Keys?.length && key === "y2") return;
    const call = calls.find((k) => k.text === text);
    const gone = bands.axes?.[i]?.label === undefined;
    if (!call && !gone) return; // uPlot draws this plain title itself: nothing of the look is set
    const fam = call ? /px (.*)$/.exec(call.font)?.[1] ?? "" : "";
    const deg = call ? (((-call.angle * 180) / Math.PI) % 360 + 360) % 360 : 0;
    axes[key] = {
      hidden: gone,
      family: fam.includes(SERIF) ? SERIF : null,
      color: call && call.fill !== style.color ? call.fill : null,
      rot: gone ? (key === "y" ? 90 : key === "y2" ? 270 : 0) : Math.round(deg),
    };
  });
  let title: PlotTitle | undefined;
  if (view.titleFont?.look) {
    title = {
      family: el.style.fontFamily.includes(SERIF) ? SERIF : null,
      color: el.style.color ? hex(el.style.color) : null,
      align: el.style.textAlign === "left" ? "left" : el.style.textAlign === "right" ? "right" : "center",
      offset: /translate\(([-\d.]+)px, ([-\d.]+)px\)/.test(el.style.transform) ? (/translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform)!.slice(1).map(Number) as [number, number]) : [0, 0],
    };
  }
  // The runs of the X title: its fillText calls (a run's rule is stroked right after its text).
  const xCalls = calls.filter((k) => c.runs && c.runs.map((r) => r.text).includes(k.text));
  const runs = c.runs
    ? xCalls.map((k) => ({
        text: k.text,
        color: k.fill !== style.color ? k.fill : null,
        pt: /(\d+(?:\.\d+)?)px/.test(k.font) && Number(/(\d+(?:\.\d+)?)px/.exec(k.font)![1]) !== Number(/(\d+(?:\.\d+)?)px/.exec(xCalls[0].font)![1]) ? Math.round((Number(/(\d+(?:\.\d+)?)px/.exec(k.font)![1]) * 3) / 4) : null,
        u: k.u,
      }))
    : undefined;
  const titleRuns = c.titleRuns
    ? Array.from(el.childNodes).map((n) => {
        const e = n as HTMLElement;
        return { text: n.textContent ?? "", color: e.style?.color ? hex(e.style.color) : null, pt: null, u: !!e.style?.textDecoration?.includes("underline") };
      })
    : undefined;
  return { axes, title, runs, titleRuns };
}

/** `rgb(r, g, b)` (what a DOM style reads back) as #rrggbb. */
function hex(css: string): string {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(css);
  return m ? `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}` : css;
}

function request(c: Case): FigureSpec {
  const view = viewOf(c);
  const document = createFigureDocument({ id: "w1-doc", name: "Look", datasetId: "d1", view });
  const get = (() => ({ ...view, focusedWindowId: "w1", windowsForSave: () => [{ id: "w1", kind: "plot", document }], autoSeriesStyles: false, defaultTrace: "Line" })) as unknown as StoreGet;
  return buildStageFigureSpec(get, DS, "look", { fmt: "svg", style: "default", dpi: 100, title: c.title ?? "", xLabel: view.xAxisLabel, yLabel: view.yAxisLabel });
}

const X_TITLE = buildColumns(DS.data, null, null, [0]).xLabel;

describe("title look, screen == export", () => {
  it.each(CASES)("canvas: $name", (c) => {
    const { axes, title, runs, titleRuns } = canvas(c, X_TITLE);
    expect(axes).toEqual(c.drawn);
    expect(title).toEqual(c.plotTitle);
    expect(runs).toEqual(c.runs);
    expect(titleRuns).toEqual(c.titleRuns);
  });

  it.each(CASES)("request: $name says the same", (c) => {
    const spec = request(c);
    for (const [key, want] of Object.entries(c.drawn) as [AxisKey, Drawn][]) {
      const st = spec.axis_label_styles?.[key];
      expect(st?.hidden === true, key).toBe(want.hidden);
      if (want.hidden) continue;
      expect(st?.family ?? null, key).toBe(want.family);
      expect(st?.color ?? null, key).toBe(want.color);
      if (st?.rotation !== undefined) expect(((st.rotation % 360) + 360) % 360, key).toBe(want.rot);
    }
    if (c.titleRuns) expect(spec.text_fonts?.title?.rich).toBe(c.view.titleFont?.look?.rich);
    if (c.runs) expect(spec.axis_label_styles?.x?.rich).toBe(c.view.axisLabelStyles?.x?.look?.rich); // sent beside the plain label
    const t = spec.text_fonts?.title;
    if (c.plotTitle) {
      expect(t?.family ?? null).toBe(c.plotTitle.family);
      expect(t?.color ?? null).toBe(c.plotTitle.color);
      expect(t?.align ?? "center").toBe(c.plotTitle.align);
      expect(t?.offset ?? [0, 0]).toEqual(c.plotTitle.offset);
    }
  });

  it("a title nobody gave a look sends none of the look keys", () => {
    const spec = request({ name: "plain", view: { yKeys: [0], axisLabelStyles: { x: { size: 16 } } }, drawn: {} });
    expect(spec.axis_label_styles?.x).toEqual({ size: 12 });
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = { cases: CASES.map((c) => ({ name: c.name, request: request(c), drawn: c.drawn, plot_title: c.plotTitle ?? null, runs: c.runs ?? null, title_runs: c.titleRuns ?? null })) };
    if (process.env.TITLE_LOOK_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
