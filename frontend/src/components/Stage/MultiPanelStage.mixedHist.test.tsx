// F-305..F-309: a histogram inset, a scatter and a step_pre line on one page, from the shared wire case
// `tests/fixtures/wire/mixed_hist_step.json` (Python half: tests/test_figure_page_mixed_hist.py). The REAL resolver
// output goes into the real `MultiPanelStage` (screen) and into `buildSpatialPageRequest` (export), and both say:
//  - the inset draws its bars and KEEPS its decoded x title (Origin shows it) in compact axis bands, so ticks and title
//    fit between the inset and its parent's axis; the parent keeps its normal bands;
//  - a step_pre curve is drawn by the PRE step builder, never left a straight line (a diagonal on screen).
import { cleanup, render, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { INSET_TICK_BAND, INSET_TITLE_BAND } from "../../lib/insetAxes";
import { defaultPageSetup } from "../../lib/pageGeometry";
import { resolveSpatialPanels } from "../../lib/originSpatialPanels";
import { buildSpatialPageRequest } from "../../lib/spatialPageExport";
import type { Dataset, OriginFigure } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

type Wire = {
  page: { width: number; height: number }; frames: NonNullable<OriginFigure["frame"]>[]; time: number[]; columns: Record<string, number[]>;
  parent: { y: string[]; x_title: string };
  inset: { y: string[]; x_title: string; hist: Record<string, unknown> };
  step: { x: number[]; y: number[]; mode: string; y_title: string };
};
const here = dirname(fileURLToPath(import.meta.url));
const wire = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/mixed_hist_step.json"), "utf-8")) as Wire;

const { created, MockUPlot } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  const plots = livePlots<{ opts: { axes?: { label?: string; size?: number; labelSize?: number }[]; series?: { paths?: unknown }[] }; data: unknown[][] }>();
  const created = plots.live;
  class MockUPlot {
    static paths = { linear: () => "linear", points: () => "points", stepped: (o: { align: number }) => `step${o.align}` };
    scales = { x: { min: 0, max: 1 } };
    constructor(opts: never, data: unknown[][]) {
      plots.add(this, { opts, data });
    }
    destroy(): void {
      plots.drop(this);
    }
    setSize(): void {}
    setScale(): void {}
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

const ds = (id: string, book: string, time: number[], cols: Record<string, number[]>): Dataset => ({
  id, name: book,
  data: {
    time, values: time.map((_, r) => Object.values(cols).map((c) => c[r])), labels: Object.keys(cols), units: Object.keys(cols).map(() => ""),
    metadata: { origin_book: book, origin_column_names: Object.keys(cols), x_column_name: "A" },
  },
});
const datasets = [
  ds("d1", "Book1", wire.time, { B: wire.columns.B }),
  ds("d2", "Book2", wire.time, { C: wire.columns.C, D: wire.columns.D }),
  ds("d3", "Book3", wire.step.x, { D: wire.step.y }),
];
const base = { x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 10, y_log: false, annotations: [] };
const figures: OriginFigure[] = [
  { ...base, name: "G", layer: 1, frame: wire.frames[0], page: wire.page, n_curves: 1, x_title: wire.parent.x_title, curves: [{ book: "Book1", x: "A", y: "B", style: "scatter" }] },
  {
    ...base, name: "G", layer: 2, frame: wire.frames[1], n_curves: 2, x_title: wire.inset.x_title,
    curves: wire.inset.y.map((y) => ({ book: "Book2", x: "", y, plotType: "histogram" as const, histBins: wire.inset.hist })),
  },
  { ...base, name: "G", layer: 3, frame: wire.frames[2], n_curves: 1, y_title: wire.step.y_title, curves: [{ book: "Book3", x: "A", y: "D", plotType: "step_pre" as const }] },
] as unknown as OriginFigure[];
const family = figures.map((figure, i) => ({ id: `f${i}`, stem: "s", datasetId: `d${i + 1}`, siblingIds: ["d1", "d2", "d3"], figure }));

beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});

describe("a histogram inset, a scatter and a step line on one page", () => {
  it("resolves every panel with its own decoded x title, the inset's too", () => {
    const { panels } = resolveSpatialPanels(family, datasets)!;
    expect(panels.map((p) => p.inset?.parent ?? null)).toEqual([null, 0, null]);
    expect(panels[0].xAxisLabel).toBe(wire.parent.x_title);
    expect(panels[1].xAxisLabel).toBe(wire.inset.x_title); // a shown title is true text
  });

  it("screen: the inset keeps its title in compact bands, the parent its own, the step curve uses the pre builder", async () => {
    const { panels } = resolveSpatialPanels(family, datasets)!;
    useApp.setState({ datasets, activeId: "d1", composition: spatialComposition(panels) });
    render(<MultiPanelStage composition={spatialComposition(panels)} />);
    await waitFor(() => expect(created.length).toBe(3));
    expect(created[0].opts.axes?.[0]?.label).toBe(wire.parent.x_title);
    const [px, ix] = [created[0].opts.axes?.[0], created[1].opts.axes?.[0]];
    expect(ix?.label).toBe(wire.inset.x_title);
    expect((ix?.size as number) + (ix?.labelSize as number)).toBeLessThanOrEqual(INSET_TICK_BAND + INSET_TITLE_BAND);
    expect((px?.size as number) + (px?.labelSize as number)).toBeGreaterThan(2 * (INSET_TICK_BAND + INSET_TITLE_BAND)); // NEG: the parent is not compact
    expect(created[2].opts.series?.[1]?.paths).toBe("step-1"); // uPlot align -1 = "pre"
    expect(created[0].opts.series?.[1]?.paths).not.toBe("step-1"); // NEG: the scatter keeps its own
  });

  it("export: the request carries the inset's title, the parent's title and the step curve's pre mode", () => {
    const { panels } = resolveSpatialPanels(family, datasets)!;
    const spec = buildSpatialPageRequest(panels, new Map(datasets.map((d) => [d.id, d.data])), defaultPageSetup())!;
    expect(spec.panels.map((p) => p.figure.x_label)).toEqual([wire.parent.x_title, wire.inset.x_title, undefined]);
    expect(spec.panels[2].figure.series_styles?.[0]).toMatchObject({ step: wire.step.mode });
  });
});
