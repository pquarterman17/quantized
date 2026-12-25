// The two layers the importer makes of one Origin layer with curves on its second Y axis (F-1600): one book, one X, one
// frame, two Y scales. What the one layer had (its plot range, legend box, marks) stands on the pair.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { originLegendFrameXY } from "../lib/originLegendState";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const N = 20;
const data: DataStruct = {
  time: Array.from({ length: N }, (_, i) => i),
  values: Array.from({ length: N }, (_, i) => [i, i / 1000]),
  labels: ["B", "C"],
  units: ["", ""],
  metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C"], column_designations: { A: "X", B: "Y", C: "Y" } },
};
const ds: Dataset = { id: "d1", name: "C:Book1", data };
const frame = { left: 0, top: 0, right: 100, bottom: 100 };

const half = (id: string, layer: number, y: string, over: Partial<OriginFigure>) => ({
  id, stem: "C", datasetId: "d1", siblingIds: ["d1"],
  figure: {
    name: "G", layer, frame, second_y_pair: true, n_curves: 1, annotations: [] as string[], curves: [{ book: "Book1", x: "A", y, xRecorded: true }],
    x_from: 0, x_to: 20, x_log: false, y_from: 0, y_to: 20, y_log: false, ...over,
  } as OriginFigure,
});

const reset = (over: Partial<OriginFigure>): void => {
  useToasts.setState({ toasts: [] });
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], xKey: null, yKeys: null, y2Keys: [], hiddenChannels: [],
    seriesStyles: {}, rowRange: undefined,
    originFigures: [half("one", 1, "B", over), half("two", 2, "C", { ...over, y_to: 0.02, legend_pos: null })],
  });
};

describe("a split layer on the plot", () => {
  beforeEach(() => reset({ row_range: { from: 5, to: 14 } }));

  it("keeps the layer's plot range with each curve on its own axis", () => {
    useApp.getState().applyOriginFigure("one");
    const s = useApp.getState();
    // on one windowed overlay (the rows outside the range blank), so both halves and Remake see the same rows
    const drawn = s.datasets.find((d) => d.id === s.activeId)!.data;
    const rows = (ch: number) => drawn.values.map((r, i) => (Number.isFinite(r[ch]) ? drawn.time[i] : null)).filter((x) => x !== null);
    const held = Array.from({ length: 10 }, (_, i) => i + 5);
    expect([rows(0), rows(1)]).toEqual([held, held]);
    expect(s.yKeys).toEqual([0, 1]);
    expect(s.y2Keys).toEqual([1]);
    expect([s.yLim, s.y2Lim]).toEqual([[0, 20], [0, 0.02]]);
  });

  it("draws neither curve when the sheet cannot hold that range, and says so", () => {
    reset({ row_range: { from: 5, to: N + 9 } });
    useApp.getState().applyOriginFigure("one");
    const s = useApp.getState();
    expect(s.yKeys).toEqual([]);
    expect(s.y2Keys).toEqual([]);
    expect(useToasts.getState().toasts.length).toBeGreaterThan(0);
  });

  it("places the host's legend box where its own scale puts it", () => {
    // as the importer restates it for a host on the second scale: the same share of the frame
    reset({ legend_pos: { x: 2, y: 19 } });
    useApp.getState().applyOriginFigure("one");
    expect(useApp.getState().legendFrameXY).toEqual(originLegendFrameXY(useApp.getState().originFigures[0].figure));
    expect(useApp.getState().legendFrameXY?.[1]).toBeCloseTo(0.05);
  });
});

// SOP_meas Graph14: the pair is one cell of a page that cannot be drawn as panels
describe("a split layer on a page the app cannot lay out", () => {
  const elsewhere = undefined; // an undecoded frame: the page has no layout to keep
  const page = (mark: boolean) => {
    reset({ second_y_pair: mark });
    const other = half("three", 3, "B", { frame: elsewhere, curves: [{ book: "Gone", x: "A", y: "B" }] });
    useApp.setState({ originFigures: [...useApp.getState().originFigures, { ...other, datasetId: null, siblingIds: ["d1"] }] });
  };

  it.each(["one", "two"])("opening half %s draws both on their own axes, and says the page is not shown", (id) => {
    page(true);
    useApp.getState().applyOriginFigure(id);
    const s = useApp.getState();
    expect(s.yKeys).toEqual([0, 1]);
    expect(s.y2Keys).toEqual([1]);
    expect(useToasts.getState().toasts.map((t) => t.msg).join(" ")).toContain("not every layer");
  });

  it("control: two layers without the mark open as before, the clicked one alone", () => {
    page(false);
    useApp.getState().applyOriginFigure("one");
    expect(useApp.getState().yKeys).toEqual([0]);
  });
});
