// The polar options on the canvas: zero and direction turn the angle labels, the step sets the spokes, the radius range sets the
// rings; whatever the options, no angle label stands on the caption or under the toolbar, at a narrow and a wide window; and a
// double-click on the ring or inside the circle opens the popup on the right section.

import { fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import PolarStageCore from "./PolarStageCore";

const ds: Dataset = {
  id: "p", name: "polar.dat", excludedRows: [],
  data: { time: Array.from({ length: 90 }, (_v, r) => r * 4), values: Array.from({ length: 90 }, (_v, r) => [1 + r / 12, 2 + r / 40]), labels: ["R", "S"], units: ["", ""], metadata: {} },
};

type Fill = { text: string; x: number; px: number; y: number; baseline: string; align: string };
let fills: Fill[] = [];
const state: Record<string, unknown> = { font: "", textBaseline: "alphabetic", textAlign: "start" };
const ctx = new Proxy(state, {
  get: (t, k: string) =>
    k === "fillText"
      ? (text: string, x: number, y: number) => fills.push({ text, x, px: Number(/(\d+)px/.exec(String(t.font))?.[1]), y, baseline: String(t.textBaseline), align: String(t.textAlign) })
      : (t[k] ??= () => undefined),
  set: (t, k: string, v) => ((t[k] = v), true),
}) as unknown as CanvasRenderingContext2D;
let getContext: typeof HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  fills = [];
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = getContext;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const extent = (f: Fill): [number, number] => (f.baseline === "top" ? [f.y, f.y + f.px] : f.baseline === "bottom" ? [f.y - f.px, f.y] : [f.y - f.px / 2, f.y + f.px / 2]);
const spread = (f: Fill): [number, number] => {
  const w = f.text.length * f.px * 0.6;
  return f.align === "left" ? [f.x, f.x + w] : f.align === "right" ? [f.x - w, f.x] : [f.x - w / 2, f.x + w / 2];
};
function draw(options: unknown, w: number, h: number) {
  fills = [];
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(w);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(h);
  const view = render(<PolarStageCore dataset={ds} yKeys={null} seriesStyles={{}} showGrid options={options} theme="dark" accent="violet" />);
  return view;
}
const angleLabels = () => fills.filter((f) => /^-?\d+(\.\d+)?°$/.test(f.text));

describe("polar options on the canvas", () => {
  it("zero at the top, clockwise: 0° over the circle, 90° at its right", () => {
    draw({ zero: 90, clockwise: true }, 600, 400);
    const l = (t: string) => angleLabels().find((f) => f.text === t)!;
    const cx = 300;
    expect(l("0°").x).toBeCloseTo(cx, 3);
    expect(l("90°").x).toBeGreaterThan(cx + 50);
    expect(l("270°").x).toBeLessThan(cx - 50);
    expect(l("0°").y).toBeLessThan(l("180°").y);
  });

  it("a step of 30 draws twelve spokes, labelled with the angle that stands there", () => {
    draw({ step: 30 }, 600, 400);
    expect(angleLabels().map((f) => f.text)).toEqual(Array.from({ length: 12 }, (_v, k) => `${k * 30}°`));
  });

  it("a fixed range with a step draws its rings and labels them", () => {
    draw({ rFrom: 0, rTo: 10, rStep: 5 }, 600, 400);
    expect(fills.filter((f) => /^\d+$/.test(f.text)).map((f) => f.text)).toEqual(["0", "5", "10"]);
  });

  it("no radius labels when they are off", () => {
    draw({ rLabelAt: "off" }, 600, 400);
    expect(fills.filter((f) => /^\d+(\.\d+)?$/.test(f.text))).toHaveLength(0);
  });

  it("no angle label stands on the caption or under the toolbar, whatever the options, narrow or wide", () => {
    for (const options of [{ zero: 90, clockwise: true }, { zero: 30, step: 30 }, { rLabelAt: 0 }, { rLabelAt: "off", step: 90, zero: 180 }, { step: 15 }]) {
      for (const [w, h] of [[360, 600], [420, 520], [600, 400], [950, 700], [1400, 500]]) {
        const view = draw(options, w, h);
        const caption = extent(fills.find((f) => f.text.startsWith("angle"))!);
        const labels = angleLabels();
        expect(labels.length).toBeGreaterThan(3);
        for (const l of labels) {
          const [t, b] = extent(l), [x0, x1] = spread(l);
          expect(b, `${JSON.stringify(options)} ${w}x${h} ${l.text} on the caption`).toBeLessThanOrEqual(caption[0]);
          expect(t, `${JSON.stringify(options)} ${w}x${h} ${l.text} under the toolbar`).toBeGreaterThanOrEqual(44);
          expect(x0, `${l.text} off the left edge`).toBeGreaterThanOrEqual(0);
          expect(x1, `${l.text} off the right edge`).toBeLessThanOrEqual(w);
        }
        view.unmount();
        vi.restoreAllMocks();
      }
    }
  });

  it("a radius value never stands on an angle label, whichever way the labels run", () => {
    const radiusTexts = () => fills.filter((f) => /^-?\d+(\.\d+)?$/.test(f.text));
    for (const at of [90, 45, 0, 315, 270, 225, 180, 135]) {
      for (const [w, h] of [[420, 520], [600, 400], [950, 700]]) {
        const view = draw({ rLabelAt: at, zero: 90, clockwise: true }, w, h);
        for (const r of radiusTexts()) {
          for (const l of angleLabels()) {
            const [r0, r1] = extent(r), [l0, l1] = extent(l), [rx0, rx1] = spread(r), [lx0, lx1] = spread(l);
            const apart = r1 <= l0 || l1 <= r0 || rx1 <= lx0 || lx1 <= rx0;
            expect(apart, `at ${at}, ${w}x${h}: ${r.text} over ${l.text}`).toBe(true);
          }
        }
        view.unmount();
        vi.restoreAllMocks();
      }
    }
  });

  it("a double-click on the ring opens the angle section, inside the circle the radius section, elsewhere nothing", () => {
    const opened: string[] = [];
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
    const { container } = render(<PolarStageCore dataset={ds} yKeys={null} seriesStyles={{}} showGrid theme="dark" accent="violet" onOpenOptions={(p) => opened.push(p)} />);
    const host = container.firstChild as HTMLElement;
    host.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 400, right: 600, bottom: 400, x: 0, y: 0, toJSON: () => ({}) });
    // centre (300, 208.5), radius 135 at this size
    fireEvent.doubleClick(host, { clientX: 300 + 50, clientY: 208.5 });
    fireEvent.doubleClick(host, { clientX: 300 + 135 + 12, clientY: 208.5 });
    fireEvent.doubleClick(host, { clientX: 5, clientY: 5 });
    expect(opened).toEqual(["radius", "angle"]);
  });
});
