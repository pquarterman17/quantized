// F-1545 through the REAL apply (`applyOriginFigure`): on an Origin page of three or more layers, a double-Y pair whose
// curves come from different books is ONE panel with a right axis. It used to be two panels on one rectangle, the opaque
// upper one hiding the lower one's curves, region bands and axis. Synthetic data; `tests/test_io_origin_page_pairs_realdata.py`
// pins the shape on the corpus.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { askConfirm } from "../components/overlays/ConfirmDialog";
import type { SpatialComposition } from "../lib/composition";
import type { Dataset, OriginCurve, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { rebuildPage } from "./originPageRebuild";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => { await loadOriginApplyLibs(); });

const book = (id: string, name: string, k: number): Dataset => ({
  id, name: `P:${name}`,
  data: {
    time: [1, 2, 3], values: [[k, k + 0.5], [2 * k, k + 0.6], [3 * k, k + 0.7]], labels: ["B", "C"], units: ["", ""],
    metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B", "C"] },
  },
});
const books = [book("d1", "Low", 1), book("d2", "UpA", 10), book("d3", "UpB", 100), book("d4", "Other", 1000)];
const TOP = { left: 1000, top: 500, right: 6000, bottom: 3000 };
const BOTTOM = { left: 1000, top: 3400, right: 6000, bottom: 5900 };
const curve = (b: string, y = "B"): OriginCurve => ({ book: b, x: "A", y, style: "line" });
const layer = (n: number, over: Partial<OriginFigure>) => ({
  id: `L${n}`, stem: "P", datasetId: n === 1 ? "d1" : n === 2 ? "d2" : "d4", siblingIds: books.map((d) => d.id),
  figure: {
    name: "Graph1", layer: n, frame: n === 3 ? BOTTOM : TOP, page: { width: 7000, height: 6400 },
    x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 4, y_log: false, n_curves: 1, annotations: [] as string[], ...over,
  } as OriginFigure,
});
const low = (over: Partial<OriginFigure> = {}) => layer(1, {
  curves: [curve("Low")], x_title: "Depth (nm)", y_title: "Nuclear",
  region_shades: [{ x1: 1, x2: 2, y1: 0, y2: 4, fill: "#ff8800" }], ...over,
});
const up = (curves: OriginCurve[], over: Partial<OriginFigure> = {}) => layer(2, { curves, n_curves: curves.length, y_from: 0, y_to: 400, y_title: "Magnetic", ...over });
const third = layer(3, { curves: [curve("Other")], y_to: 4000 });

const panels = () => (useApp.getState().composition as SpatialComposition | null)?.panels ?? [];
const toasts = () => useToasts.getState().toasts.map((t) => t.msg);
type P = { datasetId: string; yKeys: number[]; y2Keys?: number[] | null };
/** The first finite value of each column: which curve it is. `yKeys` lists the right-axis columns too, as the app does. */
const curves = (p: P, keys: number[]) => keys.map((k) => useApp.getState().datasets.find((d) => d.id === p.datasetId)!.data.values.map((r) => r[k]).find(Number.isFinite));
const left = (p: P) => curves(p, p.yKeys.filter((k) => !p.y2Keys?.includes(k)));
const right = (p: P) => curves(p, p.y2Keys ?? []);
const apply = (figs: ReturnType<typeof layer>[], id = "L1") => {
  useApp.setState({ originFigures: figs });
  useApp.getState().applyOriginFigure(id);
  return panels();
};

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  useApp.setState({
    datasets: books, activeId: null, history: [], future: [], macroSteps: [], originFigures: [],
    xKey: null, yKeys: null, y2Keys: null, hiddenChannels: [], composition: null, stackMode: false,
  });
});

describe("a double-Y pair from different books on a page of three layers", () => {
  it.each([["L1"], ["L2"], ["L3"]])("upper layer in SEVERAL books: one panel, both axes, the lower layer's bands and titles (opened from %s)", (id) => {
    const got = apply([low(), up([curve("UpA"), curve("UpB")]), third], id);
    expect(got).toHaveLength(2);
    const [pair] = got;
    expect(pair.sourceFigureIds).toEqual(["L1", "L2"]);
    expect(left(pair)).toEqual([1]); // the lower layer's curve, on the left axis
    expect(right(pair)).toEqual([10, 100]); // the upper layer's, on the right
    expect(pair).toMatchObject({ yLim: [0, 4], y2Lim: [0, 400], xAxisLabel: "Depth (nm)", yAxisLabel: "Nuclear", y2AxisLabel: "Magnetic" });
    expect(pair.regionShades).toHaveLength(1);
    expect(toasts()).toEqual([]);
  });

  it("upper layer in ONE other book: the same one panel", () => {
    const got = apply([low(), up([curve("UpA")]), third]);
    expect(got).toHaveLength(2);
    expect(left(got[0])).toEqual([1]);
    expect(right(got[0])).toEqual([10]);
  });

  it("applying the page again refreshes the one overlay instead of adding another", () => {
    const figs = [low(), up([curve("UpA"), curve("UpB")]), third];
    apply(figs);
    const n = useApp.getState().datasets.length;
    apply(figs, "L2");
    expect(useApp.getState().datasets).toHaveLength(n);
  });

  it("a reopened project builds the same page from its saved overlay; one saved before pairs were merged keeps two panels", async () => {
    const figs = [low(), up([curve("UpA"), curve("UpB")]), third];
    const applied = apply(figs);
    const libs = await loadOriginApplyLibs();
    const page = rebuildPage(useApp.getState(), "L1", libs);
    expect("composition" in page && page.composition.panels.map((p) => [p.yKeys, p.y2Keys])).toEqual(applied.map((p) => [p.yKeys, p.y2Keys]));
    // what the old build saved: an overlay for the upper layer only
    const s = useApp.getState();
    const old = s.datasets.map((d) => d.data.metadata?.origin_overlay_right
      ? { ...d, data: { ...d.data, metadata: { ...d.data.metadata, origin_overlay_right: undefined, origin_overlay_y2: undefined, origin_overlay_source: "L2", origin_overlay_entry: "L2" } } } : d);
    const before = rebuildPage({ originFigures: figs, datasets: old }, "L1", libs);
    expect("composition" in before && before.composition.panels).toHaveLength(3);
  });

  it("different X ranges stay two panels, and one notice says which layer is covered", () => {
    const got = apply([low(), up([curve("UpA"), curve("UpB")], { x_to: 9 }), third]);
    expect(got).toHaveLength(3);
    expect(toasts()).toEqual(["Graph1: layer 2 covers layer 1."]);
  });

  it("a third layer on the same frame is no pair", () => {
    apply([low(), up([curve("UpA")]), layer(3, { frame: TOP, curves: [curve("Other")], y_to: 4000 })]);
    expect(useApp.getState().datasets.some((d) => d.data.metadata?.origin_overlay_right)).toBe(false);
  });
});

describe("what only one layer of the pair carries stays on the one panel", () => {
  const two = [curve("UpA"), curve("UpB")];

  it("a fill between two plots of the upper layer", () => {
    const filled = [{ ...curve("UpA"), fillBetween: { above: "#ff0000", below: "#0000ff", alpha: 0.5, offset: 1 } }, curve("UpB")];
    const [pair] = apply([low(), up(filled), third]);
    const [first, second] = pair.y2Keys!;
    expect(pair.seriesStyles![first].fill).toMatchObject({ vs: second });
  });

  it("its drawn lines, read on the right axis and drawn on the left one", () => {
    const line = { name: "Line", kind: "line" as const, x1: 1, y1: 100, x2: 2, y2: 300 };
    const [pair] = apply([low(), up(two, { drawn_shapes: [line] }), third]);
    expect(pair.shapes).toMatchObject([{ kind: "line", x1: 1, y1: 1, x2: 2, y2: 3 }]);
  });

  it("its X title, when the lower layer has none", () => {
    const [pair] = apply([low({ x_title: "" }), up(two, { x_title: "Depth up" }), third]);
    expect(pair.xAxisLabel).toBe("Depth up");
  });

  it("the rows the user excluded in a source book", () => {
    useApp.setState({ datasets: books.map((d) => (d.id === "d2" ? { ...d, excludedRows: [1] } : d)) });
    const [pair] = apply([low(), up(two), third]);
    const ds = useApp.getState().datasets.find((d) => d.id === pair.datasetId)!;
    // the overlay holds Low's rows, then UpA's, then UpB's
    expect(ds.excludedRows).toEqual([4]);
  });

  it.each(["d1", "d2"])("a reopened page keeps both curves after a source book is gone (%s)", async (gone) => {
    const figs = [layer(1, { frame: BOTTOM, curves: [curve("Other")], y_to: 4000 }), layer(2, { ...low().figure, layer: 2 }), layer(3, { ...up([curve("UpA")]).figure, layer: 3 })];
    figs[0].datasetId = "d4";
    figs[1].datasetId = "d1";
    figs[2].datasetId = "d2";
    apply(figs);
    const libs = await loadOriginApplyLibs();
    const kept = useApp.getState().datasets.filter((d) => d.id !== gone);
    const page = rebuildPage({ originFigures: figs, datasets: kept }, "L1", libs);
    const got = "composition" in page ? page.composition.panels.find((p) => p.y2Keys?.length) : undefined;
    expect(got?.sourceFigureIds).toEqual(["L2", "L3"]);
  });
});

describe("applying a graph again", () => {
  const figs = () => [layer(1, { curves: [curve("Low"), curve("UpA")], n_curves: 2 })];
  beforeEach(() => {
    vi.mocked(askConfirm).mockReset().mockResolvedValue(false);
    useApp.setState({ datasets: books.map((d) => (d.id === "d2" ? { ...d, excludedRows: [1] } : d)) });
  });
  const overlay = () => useApp.getState().datasets.find((d) => d.data.metadata?.origin_overlay_excluded)!;

  it("is silent when the only excluded rows are the ones the build took from a source book", () => {
    apply(figs());
    expect(overlay().excludedRows).toEqual([4]);
    apply(figs());
    expect(askConfirm).not.toHaveBeenCalled();
  });

  it.each([[[4, 0]], [[]]])("still asks when the user changed the overlay's own rows (%s)", (rows) => {
    apply(figs());
    const id = overlay().id;
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, excludedRows: rows } : d)) }));
    apply(figs());
    expect(askConfirm).toHaveBeenCalledTimes(1);
  });
});
