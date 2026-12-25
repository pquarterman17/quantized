// A layer split over its two Y scales is ONE layer to the app (F-1604). For every way its halves can hold their data, on
// pages of one, two and three layers, composed or not, opened from either half: every curve is drawn once, with its own
// X values, on its own Y axis with that axis's limits, on screen and in the export request.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createFigureDocument } from "../lib/figureDocument";
import { buildFigureSpecFromDocument } from "../lib/figureSpec";
import type { OriginFigureEntry } from "../lib/originFigures";
import { otherHalf } from "../lib/originPanelPairs";
import { defaultPageSetup } from "../lib/pageGeometry";
import { defaultPlotView, snapshotView } from "../lib/plotview";
import { buildSpatialPageRequest } from "../lib/spatialPageExport";
import type { Dataset, OriginCurve, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

// every column has values of its own, so a drawn point names its curve
const book = (name: string, base: number): Dataset => ({
  id: name, name: `S:${name}`,
  data: {
    time: [0, 1, 2, 3], // column A
    values: [0, 1, 2, 3].map((i) => [base + i, base + 10 + i, 100 + base + i, (base + i + 1) / 1000]), // B, C (an X), D, E
    labels: ["B", "C", "D", "E"], units: ["", "", "", ""],
    metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B", "C", "D", "E"], column_designations: { A: "X", B: "Y", C: "X", D: "Y", E: "Y" } },
  },
});
const books = [book("Book1", 1), book("Book2", 40)];
const curve = (bookName: string, x: "A" | "C", y: "B" | "D" | "E"): OriginCurve => ({ book: bookName, x, y, xRecorded: true });
/** The points Origin plots for a curve. */
const points = (c: OriginCurve): [number, number][] => {
  const { data } = books.find((b) => b.name === `S:${c.book}`)!;
  const column = (letter: string): number[] => (letter === "A" ? data.time : data.values.map((r) => r[data.labels.indexOf(letter)]));
  return column(c.x!).map((x, i) => [x, column(c.y)[i]]);
};

const SHAPES: Record<string, [OriginCurve[], OriginCurve[]]> = {
  "one X": [[curve("Book1", "A", "B")], [curve("Book1", "A", "E")]],
  "two X columns": [[curve("Book1", "A", "B")], [curve("Book1", "C", "E")]],
  "two X columns in one half": [[curve("Book1", "A", "B"), curve("Book1", "C", "D")], [curve("Book1", "A", "E")]],
  "two books": [[curve("Book1", "A", "B")], [curve("Book2", "A", "E")]],
  "a half over two books": [[curve("Book1", "A", "B"), curve("Book2", "A", "D")], [curve("Book1", "A", "E")]],
};

const PAGE = { width: 300, height: 100 };
const at = (col: number) => ({ left: col * 100 + 5, top: 5, right: col * 100 + 95, bottom: 95 });
const X = { x_from: 0, x_to: 50, x_log: false, y_log: false };
const entry = (id: string, layer: number, curves: OriginCurve[], over: Partial<OriginFigure>): OriginFigureEntry => ({
  id, stem: "S", datasetId: curves[0].book === "Gone" ? null : curves[0].book, siblingIds: ["Book1", "Book2"],
  figure: { name: "G", layer, frame: at(0), page: PAGE, n_curves: curves.length, annotations: [], curves, ...X, y_from: 0, y_to: 200, ...over } as OriginFigure,
});
/** `[host half, other half, ...other layers]`; a page that does not compose has a layer with no frame and no data. */
const page = (shape: string, layers: number, composes: boolean): OriginFigureEntry[] => {
  const [host, other] = SHAPES[shape];
  const rest = Array.from({ length: layers - 1 }, (_, i) =>
    entry(`rest${i}`, 2 + i, [composes || i > 0 ? curve("Book1", "A", "B") : curve("Gone", "A", "B")], { frame: composes || i > 0 ? at(1 + i) : undefined }));
  return [entry("host", 1, host, { second_y_pair: true }), entry("other", layers + 1, other, { second_y_pair: true, y_to: 0.05 }), ...rest];
};

interface Drawn { dataset: Dataset; xKey: number | null; yKeys: number[]; y2Keys: number[]; yLim: unknown; y2Lim: unknown; spec: Record<string, unknown> }

/** What the stage draws: each panel of a page, or the one plot; with the request its export sends. */
function drawn(): Drawn[] {
  const s = useApp.getState();
  const dataset = (id: string | null) => s.datasets.find((d) => d.id === id)!;
  if (s.composition?.kind === "spatial") {
    const panels = s.composition.panels;
    const request = buildSpatialPageRequest(panels, new Map(s.datasets.map((d) => [d.id, d.data])), defaultPageSetup())!;
    return panels.map((p, i) => ({ dataset: dataset(p.datasetId), xKey: p.xKey, yKeys: p.yKeys!, y2Keys: p.y2Keys ?? [], yLim: p.yLim, y2Lim: p.y2Lim, spec: request.panels[i].figure as unknown as Record<string, unknown> }));
  }
  const ds = dataset(s.activeId);
  const spec = buildFigureSpecFromDocument(createFigureDocument({ id: "w", name: "W", datasetId: ds.id, view: snapshotView(s) }), ds, "x", { fmt: "png" });
  return [{ dataset: ds, xKey: s.xKey, yKeys: s.yKeys!, y2Keys: s.y2Keys ?? [], yLim: s.yLim, y2Lim: s.y2Lim, spec: spec as unknown as Record<string, unknown> }];
}

const finite = (d: Dataset, xKey: number | null, ch: number): string =>
  JSON.stringify(d.data.time.map((t, i) => [xKey == null ? t : d.data.values[i][xKey], d.data.values[i][ch]]).filter((p) => p.every((v) => typeof v === "number" && Number.isFinite(v))));

const CASES = Object.keys(SHAPES).flatMap((shape) =>
  [1, 2, 3].flatMap((layers) => (layers === 1 ? [true] : [true, false]).flatMap((composes) => ["host", "other"].map((open) => ({ shape, layers, composes, open })))));

describe("a split layer is one layer to the app", () => {
  beforeEach(() => {
    useToasts.setState({ toasts: [] });
    useApp.setState({ ...defaultPlotView(), datasets: books, activeId: null, composition: null, history: [], future: [], macroSteps: [] });
  });

  it.each(CASES)("$shape, $layers layers, composes $composes, opened from the $open half", ({ shape, layers, composes, open }) => {
    useApp.setState({ originFigures: page(shape, layers, composes) });
    useApp.getState().applyOriginFigure(open);
    const all = drawn();
    const [host, other] = SHAPES[shape];
    // the panels that hold the split layer: the ones drawing an attached (right-axis) curve
    const panel = all.filter((p) => p.y2Keys.length);
    expect(panel).toHaveLength(1);
    const p = panel[0];
    const got = p.yKeys.map((k) => [finite(p.dataset, p.xKey, k), p.y2Keys.includes(k)]);
    const want = [...host.map((c) => [JSON.stringify(points(c)), false]), ...other.map((c) => [JSON.stringify(points(c)), true])];
    expect([...got].sort()).toEqual([...want].sort());
    expect([p.yLim, p.y2Lim]).toEqual([[0, 200], [0, 0.05]]);
    // the export request asks for the same columns, axes and limits
    expect([p.spec.x_key ?? null, p.spec.y_keys, p.spec.y2_keys]).toEqual([p.xKey, p.yKeys, p.y2Keys]);
    const limits = p.spec.overrides as Record<string, unknown>;
    expect([limits.y_lim, limits.y2_lim]).toEqual([[0, 200], [0, 0.05]]);
  });
});

// RunTime_TEP Graph4: coincident layers, each with its own Y numbers, are ONE plot (Y, Y2, Y3 ...), not panels
describe.each(Object.keys(SHAPES))("%s on a page drawn as one multi-axis plot", (shape) => {
  const [host, other] = SHAPES[shape];
  const above = (id: string, layer: number, to: number) => entry(id, layer, [curve("Book2", "A", "B")], { y_to: to });
  const figures = () => [entry("host", 1, host, { second_y_pair: true }), above("third", 2, 300), entry("other", 3, other, { second_y_pair: true, y_to: 0.05 }), above("fourth", 4, 400)];
  const want = [...host, ...other, curve("Book2", "A", "B"), curve("Book2", "A", "B")].map((c) => JSON.stringify(points(c))).sort();

  it.each(["host", "other", "third", "fourth"])("opened from %s draws every curve with its own X", (open) => {
    useApp.setState({ ...defaultPlotView(), datasets: books, activeId: null, composition: null, originFigures: figures() });
    useApp.getState().applyOriginFigure(open);
    const [p, ...rest] = drawn();
    expect(rest).toEqual([]);
    expect(p.yKeys.map((k) => finite(p.dataset, p.xKey, k)).sort()).toEqual(want);
  });
});

describe("two split layers on one frame", () => {
  it("pairs the k-th host half with the k-th attached one", () => {
    const half = (id: string, layer: number) => entry(id, layer, [curve("Book1", "A", "B")], { second_y_pair: true });
    const all = [half("h1", 1), half("h2", 2), half("a1", 5), half("a2", 6)];
    expect(all.map((e) => otherHalf(e, all)?.id)).toEqual(["a1", "a2", "h1", "h2"]);
  });
});

describe("Remake in Graph Builder on a split layer", () => {
  const cases = Object.keys(SHAPES).flatMap((shape) => [1, 2, 3].flatMap((layers) => ["host", "other"].map((open) => ({ shape, layers, open }))));

  it.each(cases)("$shape, $layers layers, from the $open half: seeds the curves of both halves", async ({ shape, layers, open }) => {
    useApp.setState({ ...defaultPlotView(), datasets: books, activeId: null, composition: null, originFigures: page(shape, layers, true), history: [], future: [] });
    await useApp.getState().remakeOriginFigure(open);
    const s = useApp.getState();
    const seed = JSON.parse(JSON.stringify(s.graphBuilderSeed)) as { zones: { y: { datasetId: string; channel: number }[] } };
    const ys = (rows: [number, number][]) => JSON.stringify(rows.map((r) => r[1]));
    const seeded = seed.zones.y.map((w) => {
      const d = s.datasets.find((x) => x.id === w.datasetId)!;
      return JSON.stringify(d.data.values.map((r) => r[w.channel]).filter((v) => Number.isFinite(v)));
    });
    expect([...seeded].sort()).toEqual(SHAPES[shape].flat().map((c) => ys(points(c))).sort());
  });
});

// The halves that would each draw through an overlay of its own (a plot range, a worksheet filter, a masked cell) are still one layer.
const FILTER = { column: "C", op: ">" as const, value: 12, inclusive: false };
const special = (name: string, meta: Record<string, unknown>): Dataset => {
  const b = book(name, 1);
  return { ...b, data: { ...b.data, metadata: { ...b.data.metadata, ...meta } } };
};
const HELD = {
  "plot range": { book: books[0], fig: { row_range: { from: 1, to: 2 } }, filter: undefined, rows: (_y: string) => [1, 2] },
  "worksheet filter": { book: special("Filtered", { origin_worksheet_filter: { column_short: "C", op: ">", value: 12, inclusive: false } }), fig: {}, filter: FILTER, rows: (_y: string) => [2, 3] },
  "masked cell": { book: special("Masked", { origin_masked_cells: { B: ["", 2, "", ""] } }), fig: {}, filter: undefined, rows: (y: string) => (y === "B" ? [0, 2, 3] : [0, 1, 2, 3]) },
};
type Held = keyof typeof HELD;
interface Case { held: Held; on: "the split layer" | "the lowest layer"; kind: "composed" | "multi-axis"; open: "host" | "other" }
const HELD_CASES: Case[] = (Object.keys(HELD) as Held[]).flatMap((held) => (["the split layer", "the lowest layer"] as const).flatMap((on) =>
  (["composed", "multi-axis"] as const).flatMap((kind) => (["host", "other"] as const).map((open) => ({ held, on, kind, open })))));

/** One frame for the split layer (halves `host`, `other`), plus one more layer on its own frame or stacked on it. */
function heldPage({ held, on, kind }: Case, restFrame: unknown = at(1)): { figures: OriginFigureEntry[]; want: string[] } {
  const h = HELD[held];
  const split = on === "the split layer";
  const own = split ? h.book : books[0];
  const restBook = split ? books[1] : h.book;
  const marked = (c: OriginCurve): OriginCurve => (h.filter ? { ...c, rowFilter: h.filter } : c);
  const one = (b: Dataset, y: "B" | "E"): OriginCurve => ({ book: b.id, x: "A", y, xRecorded: true });
  const [b, e, r] = [one(own, "B"), one(own, "E"), one(restBook, "B")];
  const held1 = (id: string, layer: number, c: OriginCurve, mine: boolean, over: Partial<OriginFigure>): OriginFigureEntry => {
    const made = entry(id, layer, [mine ? marked(c) : c], { ...(mine ? h.fig : {}), ...over });
    return { ...made, siblingIds: ["Book1", "Book2", h.book.id] };
  };
  const rest = held1("rest", split ? 2 : 1, r, !split, kind === "composed" ? { frame: restFrame as OriginFigure["frame"] } : { y_to: 300 });
  const figures = [held1("host", split ? 1 : 2, b, split, { second_y_pair: true }), held1("other", 3, e, split, { second_y_pair: true, y_to: 0.05 }), rest];
  const pts = (c: OriginCurve, mine: boolean): string => {
    const { data } = [...books, h.book].find((d) => d.id === c.book)!;
    const rows = mine ? h.rows(c.y) : [0, 1, 2, 3];
    return JSON.stringify(rows.map((i) => [data.time[i], data.values[i][data.labels.indexOf(c.y)]]));
  };
  // no one overlay: layers that state different plot ranges, or a filtered layer above the first (`multiYLayerGroup`). A split layer is then its two halves
  const all = kind === "multi-axis" && held !== "plot range" && !(held === "worksheet filter" && split);
  const want = [`${pts(b, split)} on 0..200`, `${pts(e, split)} on 0..0.05`, ...(all ? [`${pts(r, !split)} on 0..300`] : [])];
  return { figures, want: want.sort() };
}

/** Every drawn series of the plot (or panel) that holds the split layer, with the limits of the axis the store draws it on. */
function splitPlot(): string[] {
  const s = useApp.getState();
  const plots = drawn().filter((p) => p.y2Keys.length);
  expect(plots).toHaveLength(1);
  const [p] = plots;
  return p.yKeys.map((k) => {
    const n = s.composition?.kind === "spatial" ? undefined : s.yAxisOf?.[k];
    const lim = (n ? s.yAxes![n - 3].lim : p.y2Keys.includes(k) ? p.y2Lim : p.yLim) as number[];
    return `${finite(p.dataset, p.xKey, k)} on ${lim[0]}..${lim[1]}`;
  }).sort();
}

const seedState = (figures: OriginFigureEntry[], held: Held): void => {
  useToasts.setState({ toasts: [] });
  useApp.setState({ ...defaultPlotView(), datasets: [...books, ...(held === "plot range" ? [] : [HELD[held].book])], originFigures: figures, activeId: null, composition: null, history: [], future: [], macroSteps: [] });
};

describe("halves with a plot range, a worksheet filter or a masked cell are one layer", () => {
  it.each(HELD_CASES)("$held on $on, $kind page, opened from the $open half", (c) => {
    const { figures, want } = heldPage(c);
    seedState(figures, c.held);
    useApp.getState().applyOriginFigure(c.open);
    expect(splitPlot()).toEqual(want);
  });

  it.each(HELD_CASES)("$held on $on, $kind page, remade from the $open half", async (c) => {
    const { figures, want } = heldPage(c);
    seedState(figures, c.held);
    await useApp.getState().remakeOriginFigure(c.open);
    const s = useApp.getState();
    const seed = JSON.parse(JSON.stringify(s.graphBuilderSeed)) as { zones: { y: { datasetId: string; channel: number }[] } };
    const seeded = seed.zones.y.map((w) => {
      const d = s.datasets.find((x) => x.id === w.datasetId)!;
      return JSON.stringify(d.data.values.map((row) => row[w.channel]).filter((v) => Number.isFinite(v)));
    });
    expect(seeded.sort()).toEqual(want.map((t) => JSON.stringify((JSON.parse(t.split(" on ")[0]) as number[][]).map((p) => p[1]))).sort());
  });
});

describe("why only the split layer is shown", () => {
  const said = (): string => useToasts.getState().toasts.map((t) => t.msg).join(" ");

  it("names a plot range when plain panels cannot draw it", () => {
    const c: Case = { held: "plot range", on: "the lowest layer", kind: "composed", open: "host" };
    seedState(heldPage(c, undefined).figures.map((f) => (f.id === "rest" ? { ...f, figure: { ...f.figure, frame: undefined } } : f)), c.held);
    useApp.getState().applyOriginFigure("host");
    expect(said()).toContain("a layer's plot range cannot be drawn on the panels here");
    expect(said()).not.toContain("not every layer resolved");
  });

  it("names the layout when every layer resolved and it was not decoded", () => {
    const figures = page("two X columns", 2, true).map((f) => (f.id.startsWith("rest") ? { ...f, figure: { ...f.figure, frame: undefined } } : f));
    seedState(figures, "plot range");
    useApp.getState().applyOriginFigure("host");
    expect(said()).not.toContain("not every layer resolved");
  });
});

// A layout that was not decoded leaves only plain panels, and those read the book: no mask, no row numbers.
const ROWS_X = { xRows: true, xStart: 100, xStep: 10 };
const BOOK_ONLY = {
  "a masked cell": { books: [HELD["masked cell"].book], curve: (y: "B" | "E"): OriginCurve => ({ book: "Masked", x: "A", y, xRecorded: true }), pts: (y: string) => (y === "B" ? [[0, 1], [2, 3], [3, 4]] : [0, 1, 2, 3].map((i) => [i, (i + 2) / 1000])) },
  "row-number X": { books: [], curve: (y: "B" | "E"): OriginCurve => ({ book: "Book1", x: "A", y, xRecorded: true, ...(y === "E" ? ROWS_X : {}) }) as OriginCurve, pts: (y: string) => [0, 1, 2, 3].map((i) => (y === "B" ? [i, 1 + i] : [100 + 10 * i, (i + 2) / 1000])) },
};
const LOST_CASES = (Object.keys(BOOK_ONLY) as (keyof typeof BOOK_ONLY)[]).flatMap((held) => ["host", "other"].map((open) => ({ held, open })));

describe("a split layer only an overlay draws right, on a page whose layout was not decoded", () => {
  const seed = (held: keyof typeof BOOK_ONLY): string[] => {
    const h = BOOK_ONLY[held];
    const made = (id: string, layer: number, y: "B" | "E", over: Partial<OriginFigure>) => ({ ...entry(id, layer, [h.curve(y)], over), siblingIds: ["Book1", "Book2", h.curve(y).book] });
    useToasts.setState({ toasts: [] });
    useApp.setState({ ...defaultPlotView(), datasets: [...books, ...h.books], activeId: null, composition: null, history: [], future: [], macroSteps: [], originFigures: [
      made("host", 1, "B", { second_y_pair: true }), made("other", 3, "E", { second_y_pair: true, y_to: 0.05 }), entry("rest", 2, [curve("Book2", "A", "B")], { frame: undefined }),
    ] });
    return [`${JSON.stringify(h.pts("B"))} on 0..200`, `${JSON.stringify(h.pts("E"))} on 0..0.05`].sort();
  };

  it.each(LOST_CASES)("$held, opened from the $open half", ({ held, open }) => {
    const want = seed(held);
    useApp.getState().applyOriginFigure(open);
    expect(splitPlot()).toEqual(want);
    expect(useToasts.getState().toasts.length).toBeGreaterThan(0);
  });

  it.each(LOST_CASES)("$held, remade from the $open half", async ({ held, open }) => {
    const want = seed(held);
    await useApp.getState().remakeOriginFigure(open);
    const s = useApp.getState();
    const { zones } = JSON.parse(JSON.stringify(s.graphBuilderSeed)) as { zones: { y: { datasetId: string; channel: number }[] } };
    const seeded = zones.y.map((w) => JSON.stringify(s.datasets.find((x) => x.id === w.datasetId)!.data.values.map((row) => row[w.channel]).filter((v) => Number.isFinite(v))));
    expect(seeded.sort()).toEqual(want.map((t) => JSON.stringify((JSON.parse(t.split(" on ")[0]) as number[][]).map((p) => p[1]))).sort());
  });
});

// Two Origin layers on one frame that are NOT one split layer keep what they drew before: the plot range pairs nothing anew.
describe("a double-Y pair with a plot range and no second axis", () => {
  const row_range = { from: 1, to: 2 };
  it.each([
    ["an X named on one layer only", [curve("Book1", "A", "B")], [{ book: "Book1", y: "E", xRecorded: true } as OriginCurve]],
    ["a second book that is gone", [curve("Book1", "A", "B"), curve("Gone", "A", "B")], [curve("Book1", "A", "E")]],
  ])("%s: two panels and the covered notice, as before", (_name, low, up) => {
    useToasts.setState({ toasts: [] });
    useApp.setState({ ...defaultPlotView(), datasets: books, activeId: null, composition: null, history: [], future: [], macroSteps: [], originFigures: [
      entry("low", 1, low, { row_range }), entry("up", 2, up, { row_range, y_to: 0.05 }), entry("side", 3, [curve("Book2", "A", "B")], { frame: at(1) }),
    ] });
    useApp.getState().applyOriginFigure("low");
    expect(drawn().map((p) => p.y2Keys.length)).toEqual([0, 0, 0]);
    expect(useToasts.getState().toasts.map((t) => t.msg).join(" ")).toContain("layer 2 covers layer 1");
  });
});
