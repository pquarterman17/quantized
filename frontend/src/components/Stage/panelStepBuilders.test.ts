// A decoded or chosen `step` style must draw as steps in EVERY multi-panel renderer, not only the single plot and the
// spatial stage: `uplotSeries` leaves a step series a straight line when `buildOpts` is not handed the step builders.
// Each renderer is built with a `step: "pre"` series (and a plain series as the NEG) and the series' path builder read.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { created, MockUPlot } = vi.hoisted(() => {
  const created: { opts: { series?: { paths?: unknown }[] } }[] = [];
  class MockUPlot {
    static paths = { linear: () => "linear", points: () => "points", stepped: (o: { align: number }) => `step${o.align}` };
    static pxRatio = 1;
    bbox = { left: 0, top: 0, width: 100, height: 100 };
    over = document.createElement("div");
    root = document.createElement("div");
    scales = { x: { min: 0, max: 1 }, y: { min: 0, max: 1 } };
    constructor(opts: { series?: { paths?: unknown }[] }) {
      created.push({ opts });
    }
    setSize(): void {}
    setScale(): void {}
    destroy(): void {}
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

import type { BreakPanel, FacetPanel } from "../../lib/facet";
import type { PlotPayload } from "../../lib/plotdata";
import type { SeriesStyle } from "../../lib/seriesStyleTypes";
import { renderBreakPanels } from "./breakPanelRender";
import { renderFacetGrid } from "./facetGridRender";
import { renderStackPanels } from "./stackPanelRender";

const payload: PlotPayload = { data: [[0, 1, 2], [1, 2, 3]] as PlotPayload["data"], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" };
const cell = { xScale: "linear", yScale: "linear", tool: "zoom", onReadout: () => {} } as const;
const step: SeriesStyle = { step: "pre", width: 1.5 };
const paths = () => created.map((c) => c.opts.series?.[1]?.paths);

beforeEach(() => {
  created.length = 0;
});

describe("a step series in a multi-panel renderer", () => {
  it("stack: drawn with the pre builder, a plain series is not", () => {
    const base = { panels: [payload], seriesLabels: [], errorBars: [], syncKey: "k", onSetScale: () => {}, box: { w: 600, h: 300 }, cell };
    renderStackPanels(document.createElement("div"), { ...base, seriesStyles: [step] });
    renderStackPanels(document.createElement("div"), { ...base, seriesStyles: [undefined] });
    expect(paths()).toEqual(["step-1", undefined]);
  });

  it("break: drawn with the pre builder, a plain series is not", () => {
    const panels: BreakPanel[] = [{ payload, channels: [0], xRange: [0, 2] }];
    const base = { panels, seriesLabels: {}, hiddenChannels: [], syncKey: "k", box: { w: 600, h: 300 }, cell };
    renderBreakPanels(document.createElement("div"), { ...base, seriesStyles: { 0: step } });
    renderBreakPanels(document.createElement("div"), { ...base, seriesStyles: {} });
    expect(paths()).toEqual(["step-1", undefined]);
  });

  it("facet: drawn with the pre builder, a plain series is not", () => {
    const panels = [{ payload, channels: [0], label: "a" }] as unknown as FacetPanel[];
    const base = { panels, seriesLabels: {}, grid: { rows: 1, cols: 1 }, gap: 0, syncKey: "k", onSetScale: () => {}, box: { w: 600, h: 300 }, cell };
    renderFacetGrid(document.createElement("div"), { ...base, seriesStyles: { 0: step } });
    renderFacetGrid(document.createElement("div"), { ...base, seriesStyles: {} });
    expect(paths()).toEqual(["step-1", undefined]);
  });
});
