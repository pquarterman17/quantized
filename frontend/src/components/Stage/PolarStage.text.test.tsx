// Item 52: the polar plot's default text. Its degree labels never touch the caption under the circle (the 270° label
// used to be drawn over it), and the top label (90°) clears the floating toolbar over the stage.
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import PolarStageCore from "./PolarStageCore";

const ds: Dataset = {
  id: "p", name: "polar.dat", excludedRows: [],
  data: { time: Array.from({ length: 90 }, (_v, r) => r * 4), values: Array.from({ length: 90 }, (_v, r) => [1 + r / 90]), labels: ["R"], units: [""], metadata: {} },
};

type Fill = { text: string; x: number; px: number; y: number; baseline: string };
let fills: Fill[] = [];
const state: Record<string, unknown> = { font: "", textBaseline: "alphabetic" };
const ctx = new Proxy(state, {
  get: (t, k: string) =>
    k === "fillText"
      ? (text: string, x: number, y: number) => fills.push({ text, x, px: Number(/(\d+)px/.exec(String(t.font))?.[1]), y, baseline: String(t.textBaseline) })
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
  vi.unstubAllGlobals();
});

/** A text's vertical extent from its baseline mode. */
const extent = (f: Fill): [number, number] => (f.baseline === "top" ? [f.y, f.y + f.px] : f.baseline === "bottom" ? [f.y - f.px, f.y] : [f.y - f.px / 2, f.y + f.px / 2]);

describe("polar plot text", () => {
  it("draws 12 px degree labels and a 15 px caption on the 600 x 400 fallback canvas", () => {
    render(<PolarStageCore dataset={ds} yKeys={null} seriesStyles={{}} showGrid theme="dark" accent="violet" />);
    expect(fills.find((f) => f.text === "270°")!.px).toBe(12);
    expect(fills.find((f) => f.text.startsWith("angle"))!.px).toBe(15);
  });

  it("no degree label overlaps the caption, and the top label clears the toolbar", () => {
    for (const [w, h] of [[600, 400], [600, 700]]) {
      fills = [];
      const host = HTMLElement.prototype;
      vi.spyOn(host, "clientWidth", "get").mockReturnValue(w);
      vi.spyOn(host, "clientHeight", "get").mockReturnValue(h);
      render(<PolarStageCore dataset={ds} yKeys={null} seriesStyles={{}} showGrid theme="dark" accent="violet" />);
      const caption = extent(fills.find((f) => f.text.startsWith("angle"))!);
      const labels = fills.filter((f) => /^\d+°$/.test(f.text));
      expect(labels).toHaveLength(8);
      for (const l of labels) expect(extent(l)[1]).toBeLessThanOrEqual(caption[0]);
      expect(Math.min(...labels.map((l) => extent(l)[0]))).toBeGreaterThanOrEqual(44);
      expect(caption[1]).toBeLessThanOrEqual(h);
      // no radius value stands over a degree label (the outermost ring's value used to sit on the 90° label)
      const radii = fills.filter((f) => /^\d+(\.\d+)?$/.test(f.text));
      expect(radii.length).toBeGreaterThan(1);
      for (const r of radii) for (const l of labels) {
        const [r0, r1] = extent(r), [l0, l1] = extent(l);
        expect(r1 <= l0 || l1 <= r0 || r.x + 40 < l.x - 20 || l.x + 20 < r.x, `${r.text} over ${l.text}`).toBe(true);
      }
      vi.restoreAllMocks();
    }
  });
});
