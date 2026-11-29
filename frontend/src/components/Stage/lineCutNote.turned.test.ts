// The cut note of a TURNED line plot (horizontal bars), pass 20 C1. The axis extras draw through the plot's upright
// view, whose top-left corner is the canvas' bottom-right, so the note was painted off the canvas ("5 plo"). It now sits
// where the upright plot's does: over the frame's top-left corner, in the band the plot reserves. Read back from the real
// uPlot draw: the point each note is painted at, in canvas pixels.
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

import { loadAxisExtras } from "../../lib/axisExtrasHook";
import type { PlotPayload } from "../../lib/plotdata";
import { orientTurnSettled } from "../../lib/uplotOrient";
import { buildOpts } from "../../lib/uplotOpts";

const NOTE = "5 plotted values lie inside an elided stretch: drawn in the break gap, not to scale";
let plots: uPlot[] = [];
let hosts: HTMLElement[] = [];
afterEach(() => {
  plots.forEach((u) => u.destroy());
  hosts.forEach((h) => h.remove());
  plots = [];
  hosts = [];
  vi.restoreAllMocks();
});
beforeAll(async () => {
  await loadAxisExtras();
  await orientTurnSettled;
});

const payload: PlotPayload = {
  data: [[0, 1, 2, 3, 4, 5], [3.1, 3.2, 3.3, 3.4, 3.5, 6]] as PlotPayload["data"],
  series: [{ label: "v", unit: "" }],
  xLabel: "x",
  xUnit: "",
};
const ARGS = { width: 480, height: 320, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: () => {} };

/** Where each string is painted: the text, its canvas position and the context's transform at that moment. */
async function painted(extra: object) {
  const proto = Object.getPrototypeOf(document.createElement("canvas").getContext("2d")) as {
    fillText: (...a: unknown[]) => void;
    getTransform?: () => DOMMatrix;
  };
  const calls: { text: string; x: number; y: number; align: string; baseline: string; matrix: number[] | null }[] = [];
  const real = proto.fillText;
  const spy = vi.spyOn(proto, "fillText");
  spy.mockImplementation(function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    const m = this.getTransform?.();
    calls.push({ text: String(a[0]), x: Number(a[1]), y: Number(a[2]), align: this.textAlign, baseline: this.textBaseline, matrix: m ? [m.a, m.b, m.c, m.d, m.e, m.f] : null });
    return real.apply(this, a);
  });
  const host = document.body.appendChild(document.createElement("div"));
  hosts.push(host);
  const u = new uPlot(buildOpts(payload, { ...ARGS, yFmt: { mode: "auto", digits: 2, breaks: [[3, 3.6]] }, ...extra } as never), payload.data, host);
  plots.push(u);
  await new Promise((r) => setTimeout(r, 30));
  spy.mockRestore();
  return { calls: calls.filter((c) => c.text === NOTE), u };
}

describe("a turned plot's cut note", () => {
  it("sits over the frame's top-left corner, as the upright plot's does, not off the canvas", async () => {
    const upright = await painted({});
    const turned = await painted({ seriesStyles: [{ bars: "horizontal" }] });
    expect(upright.calls.length).toBeGreaterThan(0);
    expect(turned.calls.length).toBeGreaterThan(0);
    for (const run of [upright, turned]) {
      const { x, y, align, baseline, matrix } = run.calls[run.calls.length - 1];
      matrix!.forEach((v, i) => expect(v).toBeCloseTo([1, 0, 0, 1, 0, 0][i], 6)); // x and y ARE canvas pixels
      const { left, top } = run.u.bbox;
      expect(align).toBe("left");
      expect(Math.abs(x - left)).toBeLessThan(1);
      expect(y).toBeLessThan(top);
      expect(y).toBeGreaterThan(0);
      expect(["alphabetic", "bottom"]).toContain(baseline);
    }
    const a = upright.calls[upright.calls.length - 1];
    const b = turned.calls[turned.calls.length - 1];
    expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBeLessThan(8); // within a text-baseline of the same place
  });

  it("paints the whole sentence inside the canvas width", async () => {
    const turned = await painted({ seriesStyles: [{ bars: "horizontal" }] });
    const { x } = turned.calls[turned.calls.length - 1];
    const ctx = turned.u.ctx;
    ctx.font = "italic 10.5px sans-serif";
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + ctx.measureText(NOTE).width).toBeLessThanOrEqual(ARGS.width * 2); // jsdom measures by length; no clip at 'x = right edge'
    expect(x).toBeLessThan(ARGS.width / 2); // the old anchor was the frame's RIGHT edge
  });
});
