// One layer of an Origin page of several, opened on its own, exports as the screen shows it (F-1650), through the REAL apply
// (`applyOriginFigure`, which every Library row, page row, double-click, drop and "open in a new window" reaches).
//
// The shape is SOP_meas Graph14's: panels at different places on the page, one of them with no curve the app can draw, so
// the page cannot be laid out and the clicked layer is drawn alone. The request used to carry the layer's frame on the WHOLE
// page and the page's size: a plot of 5.6 % of the figure in a corner. Each case compares what the screen draws from (the
// store's view) with what the export is asked to draw (the request), by number.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildFigureSpecFromDocument } from "../lib/figureSpec";
import { originSeedPage, originWholePageOf } from "../lib/originPageScale";
import { pageTitleRatio, ratioOf, tickOf } from "../lib/originTextSize";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset, OriginCurve, OriginFigure } from "../lib/types";
import { parseWorkspace } from "../lib/workspace";
import { serializeWorkspace } from "../lib/workspaceSerialize";
import { liveWindowDocument } from "./liveWindowDocument";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => { await loadOriginApplyLibs(); });

const book = (id: string, name: string, k: number): Dataset => ({
  id, name: `P:${name}`,
  data: {
    time: [0, 1, 2, 3], values: [[k], [k + 1], [k + 3], [k + 2]], labels: ["B"], units: [""],
    metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B"], column_designations: { A: "X", B: "Y" } },
  },
});
const books = [book("d1", "One", 1), book("d2", "Two", 10)];
const PAGE = { width: 4134, height: 2901, resx: 600, resy: 600 }; // 6.89 x 4.835 in
const TOP_RIGHT = { left: 2966, top: 146, right: 3911, bottom: 855 };
const TOP_LEFT = { left: 196, top: 146, right: 1141, bottom: 855 };
const BOTTOM = { left: 663, top: 1279, right: 2080, bottom: 2696 };
const TEXT = { x_title: 9, y_title: 9, tick: 6 };
const curve = (b: string): OriginCurve => ({ book: b, x: "A", y: "B", style: "line_symbol", symbol: "triangle", lineWidth: 0.5, symbolSize: 3 });
type Frame = typeof TOP_RIGHT | null;
const layer = (n: number, frame: Frame, curves: OriginCurve[], over: Partial<OriginFigure> = {}) => ({
  id: `L${n}`, stem: "P", datasetId: curves[0]?.book === "Two" ? "d2" : "d1", siblingIds: books.map((d) => d.id),
  figure: {
    name: "Graph14", layer: n, frame, page: PAGE, text_pt: TEXT,
    x_from: -0.4, x_to: 4.4, x_log: false, y_from: 0, y_to: 20, y_log: false, n_curves: curves.length, annotations: [] as string[],
    x_title: "History", y_title: "Power", curves, ...over,
  } as OriginFigure,
});
/** Three places on the page; the third holds nothing the app draws, so the page is not laid out as panels. */
const unlaid = () => [layer(1, TOP_RIGHT, [curve("One")]), layer(2, TOP_LEFT, [curve("Two")]), layer(3, BOTTOM, [])];

const open = (figs: ReturnType<typeof layer>[], id: string, opts?: { newWindow?: boolean }) => {
  useApp.setState({ originFigures: figs });
  useApp.getState().applyOriginFigure(id, opts);
  return useApp.getState();
};
const requestOf = (s = useApp.getState()) => {
  const win = s.plotWindows.find((w) => w.id === s.focusedWindowId)!;
  const ds = s.datasets.find((d) => d.id === s.activeId)!;
  return buildFigureSpecFromDocument(liveWindowDocument(s, win)!, ds, "P", { fmt: "pdf", style: "default", dpi: 100 });
};
const pages = (s = useApp.getState()) => Object.values(s.seriesStyles).flatMap((st) => (st?.originPt?.page ? [st.originPt.page] : []));

beforeEach(() => {
  useApp.setState({
    datasets: books, activeId: null, history: [], future: [], macroSteps: [], originFigures: [],
    xKey: null, yKeys: null, y2Keys: null, hiddenChannels: [], errKeys: {}, composition: null, stackMode: false, pageSetup: null,
    seriesStyles: {}, plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
  });
});

describe("a layer of a page of several, drawn on its own", () => {
  it.each([["L1", TOP_RIGHT], ["L2", TOP_LEFT]] as const)("opened from %s: one plot, marked as part of its page", (id, frame) => {
    const s = open(unlaid(), id);
    expect(s.composition).toBeNull();
    expect(pages(s)).toHaveLength(1);
    expect(pages(s)[0]).toMatchObject({ part: true, w: 6.89, text: TEXT });
    expect(pages(s)[0].frame![0]).toBeCloseTo(frame.left / PAGE.width, 9); // the page's own numbers stay on the style
  });

  it.each(["L1", "L2"])("the request for %s places no frame and takes no size from Origin's page", (id) => {
    const spec = requestOf(open(unlaid(), id));
    expect(spec.origin_page).toEqual({ ref_width_in: 6.89, ref_frac: 1, text: TEXT, alone: true });
    expect(spec.width_in).toBeUndefined();
    expect(spec.height_in).toBeUndefined();
    expect(spec.overrides?.margins).toBeUndefined();
  });

  it("screen and export agree by number: no page, the same text ratio, the same mark sizes", () => {
    const s = open(unlaid(), "L1");
    const spec = requestOf(s);
    // size: the window has no page, the request has no size (the preset's, as for any plot of the app)
    expect(s.pageSetup).toBeNull();
    expect([spec.width_in, spec.height_in]).toEqual([undefined, undefined]);
    expect(originSeedPage(s.seriesStyles)).toBeNull(); // the size dialog opens at the preset's size, not Origin's
    expect(originWholePageOf(s.seriesStyles)).toBeNull();
    // text: the canvas title is the tick size times this ratio; the request states the sizes that give the same one
    const onScreen = pageTitleRatio(Object.values(s.seriesStyles));
    expect(onScreen).toBe(1.5);
    const sent = spec.origin_page!.text!;
    expect(ratioOf(sent.x_title, tickOf(sent))).toBe(onScreen);
    // marks: the numbers the canvas draws are the numbers sent, flagged as Origin's (drawn times f, and `alone` makes f 1)
    const drawn = s.seriesStyles[s.yKeys![0]]!;
    expect(spec.series_styles?.[0]).toMatchObject({ width: drawn.width, marker_size: drawn.markerSize, origin_sized: ["width", "marker_size"] });
    expect(drawn.width).toBe(0.5);
  });

  it("is the same in a new window and after the project is saved and reopened", () => {
    const first = requestOf(open(unlaid(), "L1"));
    const s = open(unlaid(), "L1", { newWindow: true });
    expect(s.plotWindows).toHaveLength(2);
    expect(requestOf(s).origin_page).toEqual(first.origin_page);
    const saved: PlotWindow = {
      id: "w9", kind: "plot", title: "g", datasetId: s.activeId, geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 1, winState: "normal",
      view: { ...defaultPlotView(), xKey: s.xKey, yKeys: s.yKeys, seriesStyles: s.seriesStyles }, bg: "theme", linkGroup: null, pinned: false,
    };
    const loaded = parseWorkspace(serializeWorkspace({ datasets: s.datasets, plotWindows: [saved], focusedWindowId: "w9" }));
    const back = loaded.plotWindows[0].view;
    expect(Object.values(back.seriesStyles).map((st) => st?.originPt?.page?.part)).toEqual([true]);
    useApp.setState({ seriesStyles: back.seriesStyles }); // the reopened window's styles give the same request
    expect(requestOf().origin_page).toEqual(first.origin_page);
  });

  it("the user's own page size is used, still without Origin's frame", () => {
    const s = open(unlaid(), "L1");
    useApp.getState().setPageSetup({ width: 3.5, height: 2.5, unit: "in", margins: { left: 0, right: 0, top: 0, bottom: 0 }, aspectDerived: false });
    const spec = requestOf();
    expect([spec.width_in, spec.height_in]).toEqual([3.5, 2.5]);
    expect(spec.origin_page).toMatchObject({ alone: true });
    expect(spec.origin_page).not.toHaveProperty("frame");
    expect(s.composition).toBeNull();
  });
});

describe("a single plot opened where a page of panels was", () => {
  const panels = () => [layer(1, TOP_RIGHT, [curve("One")]), layer(2, TOP_LEFT, [curve("Two")])];
  /** Another graph window of the same project: one layer, a page of another shape. */
  const other = () => ({
    ...layer(1, { left: 600, top: 300, right: 2400, bottom: 2700 }, [curve("One")]), id: "S1",
    figure: { ...layer(1, { left: 600, top: 300, right: 2400, bottom: 2700 }, [curve("One")]).figure, name: "Graph2", page: { width: 3000, height: 3000, resx: 600, resy: 600 } },
  });

  it("does not keep the panels' page: the export has the plot's own page size and shape", () => {
    const first = open([...panels(), other()], "L1");
    expect(first.composition).not.toBeNull();
    expect(first.pageSetup).toMatchObject({ aspectDerived: true, width: 6 }); // the panels' page, 4134 : 2901
    useApp.getState().applyOriginFigure("S1");
    const s = useApp.getState();
    expect(s.composition).toBeNull();
    expect(s.pageSetup).toBeNull();
    const spec = requestOf(s);
    expect([spec.width_in, spec.height_in]).toEqual([5, 5]); // 3000 units at 600 per inch, square: not 6 x 4.21
    expect(spec.origin_page).toMatchObject({ ref_width_in: 5, frame: [0.2, 0.1, 0.8, 0.9] });
  });

  it("keeps a page size the user typed", () => {
    open([...panels(), other()], "L1");
    const typed = { width: 3.5, height: 2.5, unit: "in" as const, margins: { left: 0, right: 0, top: 0, bottom: 0 }, aspectDerived: false };
    useApp.getState().setPageSetup(typed);
    useApp.getState().applyOriginFigure("S1");
    expect(useApp.getState().pageSetup).toEqual(typed);
    expect(requestOf().width_in).toBe(3.5);
  });
});

describe("the whole page keeps the page layout", () => {
  it("a page of one layer sends its size and its frame, as before", () => {
    const s = open([layer(1, TOP_RIGHT, [curve("One")])], "L1");
    expect(pages(s)[0].part).toBeUndefined();
    const spec = requestOf(s);
    expect(spec.origin_page).toEqual({ ref_width_in: 6.89, ref_frac: 1, text: TEXT, frame: pages(s)[0].frame });
    expect([spec.width_in, spec.height_in]).toEqual([6.89, PAGE.height / 600]);
    expect(originSeedPage(s.seriesStyles)).toMatchObject({ width: 6.89 });
  });

  it("a double-Y page (two layers on one frame) is the whole page", () => {
    const pair = [layer(1, TOP_RIGHT, [curve("One")]), layer(2, { ...TOP_RIGHT, left: TOP_RIGHT.left - 3, right: TOP_RIGHT.right - 3 }, [curve("Two")], { y_to: 200 })];
    const s = open(pair, "L1");
    expect(s.composition).toBeNull();
    expect(pages(s).map((p) => p.part)).toEqual(pages(s).map(() => undefined));
    expect(requestOf(s).origin_page).toHaveProperty("frame");
  });

  it("a layer whose siblings state no frame is not called a part (nothing proves it)", () => {
    const s = open([layer(1, TOP_RIGHT, [curve("One")]), layer(2, null, [curve("Two")]), layer(3, null, [])], "L1");
    expect(s.composition).toBeNull();
    expect(pages(s)[0].part).toBeUndefined();
  });

  it("a page laid out as panels is not touched", () => {
    const s = open([layer(1, TOP_RIGHT, [curve("One")]), layer(2, TOP_LEFT, [curve("Two")])], "L1");
    expect(s.composition).not.toBeNull();
    expect(JSON.stringify(s.composition)).not.toContain('"part"');
  });
});
