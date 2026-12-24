// F-265: an INSET panel on the multi-panel stage sits at its own frame rect INSIDE its parent's, above it, on an opaque
// background; the DOM order stays the panel order. The resolver's own output (real `computePanelLayout` through
// `resolveSpatialPanels`) goes into the real `MultiPanelStage`. NEG: tiled panels get neither a raise nor a background.
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { resolveSpatialPanels } from "../../lib/originSpatialPanels";
import type { Dataset, OriginFigure } from "../../lib/types";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

const { created, MockUPlot } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  const plots = livePlots<{ opts: unknown; data: unknown[][] }>();
  const created = plots.live;
  class MockUPlot {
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

const mk = (id: string, book: string, cols: string[]): Dataset => ({
  id, name: book,
  data: {
    time: [1, 2, 3], values: [[1, 4], [2, 5], [3, 6]].map((r) => r.slice(0, cols.length)), labels: cols, units: cols.map(() => ""),
    metadata: { origin_book: book, origin_column_names: cols, x_column_name: "A" },
  },
});
const datasets = [mk("d1", "Book1", ["B"]), mk("d2", "Book2", ["C"])];
const fig = (layer: number, frame: OriginFigure["frame"], y: string, book: string, hist = false) =>
  ({
    name: "G", layer, frame, x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 10, y_log: false, n_curves: 1, annotations: [],
    curves: [hist
      ? { book, x: "", y, plotType: "histogram", histBins: { begin: 0, end: 10, width: 5, closed: "left", lastBin: "full", norm: "count" } }
      : { book, x: "A", y, style: "scatter" }],
  }) as OriginFigure;
const entry = (id: string, f: OriginFigure, ds: string) => ({ id, stem: "s", datasetId: ds, siblingIds: ["d1", "d2"], figure: f });

beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
});
afterEach(() => {
  cleanup(); // unmount before the ResizeObserver stub goes: a lazy child can mount in between on a slow runner
  vi.unstubAllGlobals();
});

const stageFor = (family: ReturnType<typeof entry>[]) => {
  const out = resolveSpatialPanels(family, datasets)!;
  useApp.setState({ datasets, activeId: "d1", composition: spatialComposition(out.panels) });
  return render(<MultiPanelStage composition={spatialComposition(out.panels)} />);
};

describe("an inset panel on the stage", () => {
  it("is raised above its parent, opaque, and the DOM order is still the panel order", async () => {
    const { container } = stageFor([
      entry("a", fig(1, { left: 0, top: 0, right: 1000, bottom: 800 }, "B", "Book1"), "d1"),
      entry("b", fig(2, { left: 600, top: 400, right: 900, bottom: 700 }, "C", "Book2", true), "d2"),
    ]);
    await waitFor(() => expect(created.length).toBe(2));
    const cells = [...container.querySelectorAll<HTMLElement>(".qzk-spatial-panel")];
    expect(cells).toHaveLength(2);
    const [parent, inset] = cells;
    expect(parent.style.zIndex).toBe("");
    expect(parent.style.background).toBe("");
    expect(inset.style.zIndex).toBe("2");
    expect(inset.style.background).not.toBe("");
    // placed at its own frame rect (fractions of the stage), inside its parent's
    const px = (el: HTMLElement) => [el.style.left, el.style.top, el.style.width, el.style.height].map(parseFloat);
    const [pl, pt, pw, ph] = px(parent);
    const [il, it, iw, ih] = px(inset);
    expect(il).toBeGreaterThanOrEqual(pl);
    expect(it).toBeGreaterThanOrEqual(pt);
    expect(il + iw).toBeLessThanOrEqual(pl + pw + 1);
    expect(it + ih).toBeLessThanOrEqual(pt + ph + 1);
    expect(iw).toBeLessThan(pw / 2);
  });

  it("NEG: tiled panels get no raise and no background", async () => {
    const { container } = stageFor([
      entry("a", fig(1, { left: 0, top: 0, right: 1000, bottom: 450 }, "B", "Book1"), "d1"),
      entry("b", fig(2, { left: 0, top: 550, right: 1000, bottom: 1000 }, "C", "Book2", true), "d2"),
    ]);
    await waitFor(() => expect(created.length).toBe(2));
    for (const el of container.querySelectorAll<HTMLElement>(".qzk-spatial-panel")) {
      expect(el.style.zIndex).toBe("");
      expect(el.style.background).toBe("");
    }
  });
});
