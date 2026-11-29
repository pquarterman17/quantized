// A LINE plot's broken Y axis says which plotted values are drawn inside an elided stretch (pass 18's carry-over
// of #1269's note for the Stat plots). The canvas reads the values from its payload and error bars
// (`lib/axisBreakNote.ts`), the export from the request's arrays (`calc/figure_cut_note.py`); both ask the ONE predicate
// and both read `tests/fixtures/wire/line_value_cut.json` (Python half: `tests/test_line_cut_note.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const g = globalThis as { Path2D?: unknown };
  g.Path2D ??= class {
    moveTo() {}
    lineTo() {}
    rect() {}
    arc() {}
    closePath() {}
    addPath() {}
    bezierCurveTo() {}
  };
  const mq = { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
  window.matchMedia ??= (() => mq) as unknown as typeof window.matchMedia;
});

import uPlot from "uplot";

import { valuesInCut } from "../../lib/axisBreakCut";
import { lineCutNote, lineCutValues, type CutPart } from "../../lib/axisBreakNote";
import { loadAxisExtras } from "../../lib/axisExtrasHook";
import type { BreakPanel } from "../../lib/facet";
import type { PlotPayload } from "../../lib/plotdata";
import { buildOpts } from "../../lib/uplotOpts";
import { renderBreakPanels } from "./breakPanelRender";

type Case = { name: string; breaks: [number, number][]; on?: "y2"; turned?: boolean; x: (number | null)[]; series: { y: (number | null)[]; plus?: number[]; minus?: number[]; overlay?: boolean; stack?: boolean; axis?: number }[]; count: number; note: string | null };
const ON = (c: Case): 0 | 1 => (c.on === "y2" ? 1 : 0);
const styles = (c: Case) => c.series.map((s) => (s.stack || c.turned ? { ...(s.stack ? { stack: true } : {}), ...(c.turned ? { bars: "horizontal" as const } : {}) } : undefined));
const here = dirname(fileURLToPath(import.meta.url));
const CASES = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/line_value_cut.json"), "utf-8")).cases as Case[];

/** The canvas' view of a fixture case: one payload column and one error span per series. */
function part(c: Case): CutPart {
  return {
    payload: {
      data: [c.x, ...c.series.map((s) => s.y)],
      series: c.series.map((s) => ({ axis: s.axis ?? 0, ...(s.overlay ? { overlay: true } : {}) })),
    },
    styles: styles(c),
    errorSpans: new Map(c.series.flatMap((s, i) => (s.plus ? [[i + 1, [{ axis: "y" as const, plus: s.plus, minus: s.minus ?? [] }]] as const] : []))),
  };
}

describe("the canvas' note is the fixture's", () => {
  it.each(CASES.map((c) => [c.name, c] as const))("%s", (_n, c) => {
    expect(valuesInCut(lineCutValues([part(c)], ON(c)), c.breaks)).toHaveLength(c.count);
    expect(lineCutNote([part(c)], c.breaks, ON(c))).toBe(c.note);
  });

  it("no break, or a break clear of the values, says nothing", () => {
    expect(lineCutNote([part(CASES[0])], [])).toBeNull();
    expect(lineCutNote([part(CASES[0])], [[1000, 2000]])).toBeNull();
  });

  it("a hidden series draws nothing, so it is not counted", () => {
    const p = { ...part(CASES[0]), hidden: [true] };
    expect(lineCutNote([p], CASES[0].breaks)).toBeNull();
  });

  it("a series on the second Y axis is not on the broken axis", () => {
    const p = part(CASES[0]);
    p.payload = { ...p.payload, series: [{ axis: 1 }] };
    expect(lineCutNote([p], CASES[0].breaks)).toBeNull();
  });
});

let plots: uPlot[] = [];
let hosts: HTMLElement[] = [];
afterEach(() => {
  plots.forEach((u) => u.destroy());
  hosts.forEach((h) => h.remove());
  plots = [];
  hosts = [];
  vi.restoreAllMocks();
});
beforeAll(loadAxisExtras);

/** Every string painted on a canvas while `run` builds and draws. */
async function painted(run: () => uPlot[]): Promise<string[]> {
  const ctxProto = Object.getPrototypeOf(document.createElement("canvas").getContext("2d")) as { fillText: (...a: unknown[]) => void };
  const texts: string[] = [];
  const real = ctxProto.fillText;
  const spy = vi.spyOn(ctxProto, "fillText");
  spy.mockImplementation(function (this: unknown, ...a: unknown[]) {
    texts.push(String(a[0]));
    return real.apply(this, a);
  });
  plots = run();
  await new Promise((r) => setTimeout(r, 30));
  spy.mockRestore();
  return texts;
}

const host = () => {
  const h = document.body.appendChild(document.createElement("div"));
  hosts.push(h);
  return h;
};
const payloadOf = (c: Case): PlotPayload => ({
  data: [c.x, ...c.series.map((s) => s.y)] as PlotPayload["data"],
  series: c.series.map((s, i) => ({ label: `s${i}`, unit: "", ...(s.axis ? { axis: s.axis } : {}) })),
  xLabel: "x",
  xUnit: "",
});
const ARGS = { width: 480, height: 320, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: () => {} };
const brk = (breaks: [number, number][]) => ({ mode: "auto", digits: 2, breaks });
const flat = (c: Case, extra: object) => [new uPlot(buildOpts(payloadOf(c), { ...ARGS, ...extra } as never), payloadOf(c).data, host())];
/** The case drawn the way the canvas draws it: its break on the axis the case names, its stacks and its turn. */
const drawn = (c: Case) => flat(c, { [c.on === "y2" ? "y2Fmt" : "yFmt"]: brk(c.breaks), seriesStyles: styles(c) });

describe("the flat plot paints it over its top-left corner", () => {
  it.each(CASES.filter((c) => c.note !== null && !c.series.some((s) => s.plus)).map((c) => [c.name, c] as const))("%s", async (_n, c) => {
    expect(await painted(() => drawn(c))).toContain(c.note);
  });

  it("paints nothing without a break, with a break clear of the values, or on a log axis", async () => {
    const c = CASES[0];
    const said = (t: string[]) => t.some((s) => s.includes("elided stretch"));
    expect(said(await painted(() => flat(c, {})))).toBe(false);
    expect(said(await painted(() => flat(c, { yFmt: brk([[1000, 2000]]) })))).toBe(false);
    expect(said(await painted(() => flat(c, { yScale: "log", yFmt: brk(c.breaks) })))).toBe(false);
  });

  it("the note reserves its own band above the frame", () => {
    const c = CASES[0];
    const withNote = buildOpts(payloadOf(c), { ...ARGS, yFmt: brk(c.breaks) } as never);
    const plugin = withNote.plugins?.find((p) => p.opts);
    const grown = plugin?.opts?.({} as uPlot, { ...withNote, padding: [null, null, null, null] });
    expect((grown?.padding?.[0] ?? 0) as number).toBeGreaterThanOrEqual(20);
  });
});

describe("error-bar ends through the real error spans of the canvas", () => {
  it("a bar end inside the cut is counted, drawn through buildOpts", async () => {
    const c = CASES.find((k) => k.name === "error-bar ends inside the cut") as Case;
    const spans = new Map([[1, [{ axis: "y" as const, plus: c.series[0].plus as number[], minus: c.series[0].minus as number[] }]]]);
    const texts = await painted(() => flat(c, { yFmt: brk(c.breaks), errorSpans: spans }));
    expect(texts).toContain(c.note);
  });
});

function panel(xs: number[], ys: number[], xRange: [number, number]): BreakPanel {
  const payload: PlotPayload = { data: [xs, ys] as PlotPayload["data"], series: [{ label: "S", unit: "" }], xLabel: "x", xUnit: "" };
  return { payload, channels: [0], xRange };
}
const row = (hidden: number[]) => () =>
  renderBreakPanels(host(), {
    panels: [panel([0, 1, 2], [1, 20, 5], [0, 2]), panel([10, 11, 12], [50, 150, 60], [10, 12])],
    seriesLabels: {}, seriesStyles: {}, hiddenChannels: hidden, syncKey: "cut-note", box: { w: 800, h: 300 }, yAuto: true,
    cell: { xScale: "linear", yScale: "linear", yLim: [1, 150], tool: "zoom", onReadout: vi.fn(), yFmt: brk([[10, 100]]) },
  } as Parameters<typeof renderBreakPanels>[1]);

describe("an X-break row says it once, over every panel", () => {
  it("counts the values of BOTH panels in one note on the outer panel", async () => {
    // 20 (panel 0), 50 and 60 (panel 1) are inside (10, 100); the note is painted once.
    const texts = await painted(row([]));
    // (a redraw after the row's layout pass paints the same line again: one distinct note)
    expect([...new Set(texts.filter((t) => t.includes("elided stretch")))]).toEqual(["3 plotted values lie inside an elided stretch: drawn in the break gap, not to scale"]);
  });

  it("a hidden channel is left out", async () => {
    expect((await painted(row([0]))).some((t) => t.includes("elided stretch"))).toBe(false);
  });
});

describe("both axes broken: each says its own, one line above the other", () => {
  it("paints the primary note and the Y2 note, and reserves two lines", async () => {
    const c = CASES.find((k) => k.on === "y2") as Case;
    const both = { ...c, series: [{ y: [1, 20, 150] }, { y: [1, 50, 150], axis: 1 }], x: [0, 1, 2] };
    const texts = await painted(() => flat(both, { yFmt: brk(c.breaks), y2Fmt: brk(c.breaks) }));
    expect(texts.filter((t) => t.includes("elided stretch")).sort()).toEqual([
      "1 plotted value lies inside an elided stretch: drawn in the break gap, not to scale",
      "Y2 axis: 1 plotted value lies inside an elided stretch: drawn in the break gap, not to scale",
    ]);
    const opts = buildOpts(payloadOf(both), { ...ARGS, yFmt: brk(c.breaks), y2Fmt: brk(c.breaks) } as never);
    const grown = opts.plugins?.find((p) => p.opts)?.opts?.({} as uPlot, { ...opts, padding: [null, null, null, null] });
    expect((grown?.padding?.[0] ?? 0) as number).toBeGreaterThanOrEqual(35);
  });
});
