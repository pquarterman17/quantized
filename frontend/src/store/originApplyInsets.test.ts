// F-265/F-266 through the REAL multi-panel apply (`applyOriginFigure`): a scatter layer with a histogram layer drawn
// INSIDE its frame is applied as two panels, the second an inset of the first (the SOP_meas Graph3 shape), and a
// histogram strip whose own axis ends inside its last bin keeps that axis. Negative controls: a partial overlap and a
// nested inset keep the ordinal fallback; an inset with no decoded frame is never placed.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { SpatialComposition } from "../lib/composition";
import type { Dataset, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const BINS = { begin: -30, end: 80, width: 20, closed: "left", lastBin: "full", norm: "count" } as const;
// Origin keeps a histogram's data in its own book (SOP_meas): a SECOND dataset, so the page is not a double-Y pair
const ds: Dataset = {
  id: "d1",
  name: "P:Book1",
  data: {
    time: [1, 2, 3, 4, 5], values: [[5], [6], [7], [8], [9]], labels: ["B"], units: [""],
    metadata: { origin_book: "Book1", origin_column_names: ["B"], x_column_name: "A" },
  },
};
const ds2: Dataset = {
  id: "d2",
  name: "P:Book2",
  data: {
    time: [1, 2, 3, 4, 5],
    values: [[-30, 0], [-10, 10], [10, 12], [30, 12], [50, 50]],
    labels: ["C", "D"],
    units: ["", ""],
    metadata: { origin_book: "Book2", origin_column_names: ["C", "D"], x_column_name: "A" },
  },
};
type Frame = OriginFigure["frame"];
const SCATTER: Frame = { left: 926, top: 326, right: 5315, bottom: 3859 };
const INSET: Frame = { left: 3686, top: 2167, right: 5151, bottom: 3282 };
const STRIP: Frame = { left: 926, top: 4000, right: 5315, bottom: 4600 };

const entry = (id: string, layer: number, frame: Frame, over: Partial<OriginFigure>) => ({
  id, stem: "P", datasetId: layer === 1 ? "d1" : "d2", siblingIds: ["d1", "d2"],
  figure: {
    name: "Graph3", layer, frame, x_from: 0, x_to: 90, x_log: false, y_from: 0, y_to: 10, y_log: false,
    n_curves: 1, annotations: [] as string[], ...over,
  } as OriginFigure,
});
const scatter = entry("L1", 1, SCATTER, { curves: [{ book: "Book1", x: "A", y: "B", style: "scatter" }] });
const hist = (id: string, layer: number, frame: Frame, x: [number, number]) =>
  entry(id, layer, frame, {
    x_from: x[0], x_to: x[1], y_from: 0, y_to: 3,
    curves: ["C", "D"].map((y) => ({ book: "Book2", x: "", y, plotType: "histogram" as const, histBins: BINS })),
  });

const compositionOf = (): SpatialComposition["panels"] => {
  const c = useApp.getState().composition;
  return c && "panels" in c ? (c as SpatialComposition).panels : [];
};
const apply = (figs: ReturnType<typeof entry>[]) => {
  useApp.setState({ originFigures: figs });
  useApp.getState().applyOriginFigure("L1");
  return compositionOf();
};

beforeEach(() => {
  useApp.setState({
    datasets: [ds, ds2], activeId: null, history: [], future: [], macroSteps: [],
    xKey: null, yKeys: null, y2Keys: null, hiddenChannels: [], composition: null, stackMode: false,
  });
});

describe("an inset histogram layer through the real apply", () => {
  it("applies the scatter and the inset as two panels in ONE cell, the inset above its parent at its own rect", () => {
    const panels = apply([scatter, hist("L2", 2, INSET, [-40, 90])]);
    expect(panels).toHaveLength(2);
    expect(panels[0].inset).toBeUndefined();
    expect(panels[1].inset).toEqual({ parent: 0 });
    expect([panels[1].row, panels[1].col]).toEqual([panels[0].row, panels[0].col]);
    // the frame rects: the parent fills the composition, the inset sits where its frame sits inside the parent
    expect(panels[0].frameRect).toEqual({ left: 0, top: 0, width: 1, height: 1 });
    const pw = SCATTER!.right - SCATTER!.left;
    const ph = SCATTER!.bottom - SCATTER!.top;
    expect(panels[1].frameRect!.left).toBeCloseTo((INSET!.left - SCATTER!.left) / pw, 12);
    expect(panels[1].frameRect!.top).toBeCloseTo((INSET!.top - SCATTER!.top) / ph, 12);
    expect(panels[1].frameRect!.width).toBeCloseTo((INSET!.right - INSET!.left) / pw, 12);
    expect(panels[1].frameRect!.height).toBeCloseTo((INSET!.bottom - INSET!.top) / ph, 12);
    // the inset is a histogram series with the layer's own axis
    expect(panels[1].seriesStyles?.[0]).toMatchObject({ hist: BINS, bars: true });
    expect(panels[1].xLim).toEqual([-40, 90]);
    expect(useApp.getState().stackMode).toBe(true);
  });

  it("keeps a histogram strip's own axis when it ends inside the last bin (the bars are clipped there)", () => {
    const panels = apply([scatter, hist("L2", 2, STRIP, [-30, 80])]);
    expect(panels).toHaveLength(2);
    expect(panels[1].inset).toBeUndefined(); // a strip below the scatter is a tile
    expect(panels[1].xLim).toEqual([-30, 80]);
    expect(panels[1].seriesStyles?.[0]).toMatchObject({ hist: BINS });
  });

  it("NEG: a partial overlap is not an inset", () => {
    const crossing: Frame = { left: 4000, top: 2167, right: 6000, bottom: 3282 };
    const panels = apply([scatter, hist("L2", 2, crossing, [-30, 90])]);
    expect(panels).toHaveLength(2); // still applied as panels (page placement), none an inset
    expect(panels.every((p) => p.inset === undefined)).toBe(true);
  });

  it("NEG: an inset nested inside an inset is not placed", () => {
    const innermost: Frame = { left: 4000, top: 2400, right: 4500, bottom: 2900 };
    const panels = apply([scatter, hist("L2", 2, INSET, [-30, 90]), hist("L3", 3, innermost, [-30, 90])]);
    expect(panels).toHaveLength(3);
    expect(panels.every((p) => p.inset === undefined)).toBe(true);
  });
});
