// The plot under a title that takes two lines (review round six, 1): the host cuts what stands out of it, so uPlot must get the height the
// title REALLY leaves. Real uPlot; the title's laid-out height is stubbed, and the observer fires as the browser does before it paints.
import { act, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import type { PlotPayload } from "../../lib/plotdata";
import PlotViewport, { type PlotViewportProps } from "./PlotViewport";

vi.hoisted(() => {
  const mm = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, { matchMedia: (globalThis as { matchMedia?: unknown }).matchMedia ?? mm });
});

const PAYLOAD: PlotPayload = { data: [[0, 1, 2], [10, 20, 30]], series: [{ label: "M", unit: "emu" }], xLabel: "Field", xUnit: "Oe" };
let lines = 2;
let fire: (() => void) | null = null;
class RO {
  constructor(private cb: ResizeObserverCallback) {}
  observe(el: Element): void { if (el.className === "u-title") fire = () => this.cb([], {} as ResizeObserver); }
  unobserve(): void {}
  disconnect(): void {}
}
beforeEach(() => {
  lines = 2;
  vi.stubGlobal("ResizeObserver", RO);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return this.className === "u-title" ? 20 * lines + 4 : 0; });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const props = (title: string): PlotViewportProps => ({ displayPayload: PAYLOAD, plotRef: createRef<uPlot | null>(), theme: "light", accent: "blue", peakWizardEdit: null, anchorEdit: null,
  yScale: "linear", xScale: "linear", tool: "zoom", title, onReadout: vi.fn() }) as unknown as PlotViewportProps;

it("gives the plot what a wrapped title leaves of its host, again when the title takes another line", () => {
  const p = props("Gene defects predict peak in\nIFNmRNA expression vs MOI");
  render(<PlotViewport {...p} />);
  expect(p.plotRef.current!.root.querySelector(".u-title")!.textContent).toContain("\n"); // the break is in the text the stylesheet keeps
  expect(fire).not.toBeNull(); // the title itself is watched: a font that lands changes it, not the host
  act(() => fire!());
  expect(p.plotRef.current!.height).toBe(400 - 44);
  lines = 3;
  act(() => fire!());
  expect(p.plotRef.current!.height).toBe(400 - 64);
});
