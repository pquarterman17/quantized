// F-1613: opening Origin graph A and then graph B shows B exactly as opening B alone does. Every view field is compared
// (`snapshotView`, whose list is `defaultPlotView()`'s own, so a new field joins by itself), with the panels, the stage tab and
// the window document's axis breaks and error bars, and the export request of a single plot. The corpus half is realdata: it runs only under
// `tests/test_origin_apply_order.py`, which dumps the imports into QZ_ORIGIN_ORDER.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildOriginFigureEntries } from "../lib/originFigureEntries";
import type { OriginFigureEntry } from "../lib/originFigures";
import { forgetPagesShown } from "../lib/originSamePage";
import { defaultPlotView, snapshotView, type PlotView } from "../lib/plotview";
import type { Dataset, DataStruct, OriginCurve, OriginFigure } from "../lib/types";
import { buildStageFigureSpec } from "../lib/figureSpecStage";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { USER_FIELDS } from "./originApplyReset";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";
import { commitFocusedWindow } from "./windowDocuments";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

const DUMPS = process.env.QZ_ORIGIN_ORDER;

function fresh(datasets: Dataset[], figures: OriginFigureEntry[]): void {
  forgetPagesShown();
  useApp.setState({
    ...defaultPlotView(), datasets, originFigures: figures, activeId: null, composition: null, stageTab: "plot",
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1", windowArrangements: {},
    history: [], future: [], macroSteps: [], techniqueViewMemory: {},
  });
}

/** The view the app shows, field by field. The id of an overlay sheet an apply builds is a counter: it is written as its name. */
function shown(): Record<string, string> {
  const s = useApp.getState();
  const win = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  const doc = win && commitFocusedWindow(win, s).document; // as a save writes it: a focused window's record lags the live view
  const names = new Map(s.datasets.map((d) => [d.id, d.name]));
  const text = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (typeof x === "string" && names.has(x) ? `sheet ${names.get(x)}` : x === undefined ? null : x)) ?? "null";
  const all = { ...snapshotView(s), composition: s.composition, stageTab: s.stageTab, sheet: s.activeId, axisBreaks: doc?.plot.axisBreaks, errorBars: doc?.bindings.errors, export: exported() };
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, text(v).replace(/ds-\d+/g, (id) => names.get(id) ?? id)]));
}

/** The export request of the plot on the stage (a page of panels exports `composition` with the fields above; the Stat Stage its picks). */
function exported(): unknown {
  const s = useApp.getState();
  const ds = s.datasets.find((d) => d.id === s.activeId);
  if (!ds || s.composition || s.statMode) return null;
  try {
    return buildStageFigureSpec(useApp.getState, ds, "figure", { fmt: "pdf", style: "default", dpi: 300, title: s.plotTitle });
  } catch (error) {
    return String(error); // a plot with nothing to export says so, in both orders
  }
}

const open = (id: string): void => useApp.getState().applyOriginFigure(id);

/** The fields that differ between "B after `before`" and "B alone". */
function leaks(datasets: Dataset[], figures: OriginFigureEntry[], before: string[], b: string): string[] {
  fresh(datasets, figures);
  open(b);
  const alone = shown();
  fresh(datasets, figures);
  for (const a of before) open(a);
  open(b);
  const after = shown();
  return Object.keys(alone).filter((k) => alone[k] !== after[k]).map((k) => `${k}: ${after[k].slice(0, 80)} instead of ${alone[k].slice(0, 80)}`);
}

beforeAll(async () => { await loadOriginApplyLibs(); });

const book = (id: string, name: string, k: number): Dataset => ({
  id, name: `P:${name}`,
  data: {
    time: [1, 2, 3, 4], values: [[k, 2 * k, 1], [2 * k, k, 1], [3 * k, k, 2], [k, k, 2]], labels: ["B", "C", "D"], units: ["", "", ""],
    metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B", "C", "D"] },
  },
});
const books = [book("d1", "One", 1), book("d2", "Two", 10)];
const curve = (b: string, y = "B", over: Partial<OriginCurve> = {}): OriginCurve => ({ book: b, x: "A", y, style: "line", ...over });
const page = (name: string, layer: number, over: Partial<OriginFigure>, datasetId = "d1"): OriginFigureEntry => ({
  id: `${name}-${layer}`, stem: "P", datasetId, siblingIds: books.map((d) => d.id),
  figure: { name, layer, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 4, y_log: false, n_curves: 1, annotations: [], curves: [curve("One")], ...over } as OriginFigure,
});
/** What a graph can carry, each on the graph that opens first. */
const FULL: Partial<OriginFigure> = {
  plot_title: "A title", legend_title: "Heading", legend_pos: { x: 1, y: 1 }, show_legend: false, x_title: "X of A", y_title: "Y of A",
  x_log: true, x_from: 1, y_log: true, y_from: 1, x_step: 2, y_step: 3, annotations: ["note"], annotation_marks: [{ text: "note", x: 2, y: 2 }],
  region_shades: [{ x1: 1, x2: 2, y1: 0, y2: 4, fill: "#ff8800" }], ref_lines: [{ axis: "x", value: 2 }],
  drawn_shapes: [{ name: "Line", kind: "line", x1: 1, y1: 1, x2: 2, y2: 2 }], page: { width: 7000, height: 3000 },
} as Partial<OriginFigure>;
const FIGURES: OriginFigureEntry[] = [
  page("Full", 1, FULL),
  page("Bare", 1, {}),
  page("Reversed", 1, { x_from: 4, x_to: 0, y_from: 4, y_to: 0, curves: [curve("One", "C")] }),
  page("Other", 1, { curves: [curve("Two")] }, "d2"),
  page("Two", 1, { ...FULL, plot_title: "Two" }), page("Two", 2, { x_log: true, x_from: 1, /* one X axis: with two it is no double-Y pair (F-1662) */ y_to: 40, y_title: "Right", curves: [curve("One", "C")] }),
  page("Cross", 1, { curves: [curve("One"), curve("Two")], n_curves: 2, plot_title: "Cross" }),
  page("Panels", 1, { frame: { left: 1000, top: 500, right: 6000, bottom: 3000 }, page: { width: 7000, height: 6400 } }),
  page("Panels", 2, { frame: { left: 1000, top: 3400, right: 6000, bottom: 5900 }, page: { width: 7000, height: 6400 }, curves: [curve("One", "C")] }),
  page("Box", 1, { curves: [curve("One", "B", { plotType: "box" } as Partial<OriginCurve>)], stat_box: {} } as Partial<OriginFigure>),
  page("Polar", 1, { coordinates: "polar", x_title_hidden: true } as Partial<OriginFigure>),
];
const opened = FIGURES.map((f) => f.id);

describe("graph A, then graph B, is graph B", () => {
  beforeEach(() => fresh(books, FIGURES));

  it.each(opened)("every other graph first, then %s", (b) => {
    for (const a of opened) expect(leaks(books, FIGURES, [a], b), `${a} then ${b}`).toEqual([]);
  });

  it("the synthetic graphs reach the fields that leaked", () => {
    // each of these holds something else than its default on at least one of the graphs, so the comparison above is no comparison of defaults
    const plain = defaultPlotView();
    const moved = new Set<string>();
    for (const id of opened) {
      fresh(books, FIGURES);
      open(id);
      const v = snapshotView(useApp.getState());
      for (const k of Object.keys(plain) as (keyof PlotView)[]) if (JSON.stringify(v[k]) !== JSON.stringify(plain[k])) moved.add(k);
    }
    for (const k of ["plotTitle", "legendTitle", "legendPos", "legendFrameXY", "showLegend", "pageSetup", "axisLabelStyles", "stackMode", "statMode", "statPicks", "polarMode", "y2Keys", "y2Lim", "xReversed", "xStep", "annotations", "regionShades", "refLines", "shapes"]) expect(moved, k).toContain(k);
  });

  it("no graph writes a field that is the user's alone", () => {
    for (const id of opened) {
      fresh(books, FIGURES);
      open(id);
      const plain = defaultPlotView();
      for (const k of USER_FIELDS) expect(useApp.getState()[k], `${id} ${k}`).toEqual(plain[k]);
    }
  });
});

describe("what the user set on the window", () => {
  const edit = () => useApp.setState({
    plotTitle: "Typed", legendFont: { size: 22 } as never, axisLabelOffsets: { x: [3, 4] } as never, plotTemplate: "aps" as never, legendXY: [0.5, 0.5],
    annotations: [...useApp.getState().annotations, { id: "mine", x: 1, y: 1, text: "mine" }],
  });

  it("the page again: its own title and legend place come back, a look no graph carries and the user's note stay", () => {
    fresh(books, FIGURES);
    open("Full-1");
    edit();
    open("Full-1");
    expect(useApp.getState()).toMatchObject({ plotTitle: "A title", legendXY: null, legendFont: { size: 22 }, axisLabelOffsets: { x: [3, 4] }, plotTemplate: "aps" });
    expect(useApp.getState().annotations.map((a) => a.id)).toContain("mine");
  });

  it("a page without a title takes a typed title away too, and undo brings it back", () => {
    fresh(books, FIGURES);
    open("Bare-1");
    edit();
    open("Bare-1");
    expect(useApp.getState().plotTitle).toBe("");
    useApp.getState().undo();
    expect(useApp.getState().plotTitle).toBe("Typed");
  });

  it("another page starts clean; the window's style sheet and a page size the user typed stay", () => {
    fresh(books, FIGURES);
    open("Full-1");
    edit();
    const typed = { width: 5, height: 4, unit: "in", margins: { l: 0, r: 0, t: 0, b: 0 } } as never;
    useApp.setState({ pageSetup: typed });
    open("Reversed-1");
    expect(useApp.getState()).toMatchObject({ plotTitle: "", legendFont: undefined, axisLabelOffsets: {}, plotTemplate: "aps", pageSetup: typed, annotations: [] });
  });
});

describe.skipIf(!DUMPS)("the corpus, graph after graph", () => {
  it("random pairs of every project", () => {
    let seed = 20261225; // a fixed sequence: a failure names a pair that can be opened again
    const pick = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const faults: string[] = [];
    const counts = { projects: 0, pairs: 0, titleBefore: 0 };
    for (const file of readdirSync(DUMPS!).filter((f) => f.endsWith(".json")).sort()) {
      const dump = JSON.parse(readFileSync(join(DUMPS!, file), "utf8")) as { figures: OriginFigure[]; books: DataStruct[] };
      const datasets: Dataset[] = dump.books.map((data, i) => ({ id: `b${i}`, name: `S:${String(data.metadata?.origin_book ?? i)}`, data }));
      const figures = buildOriginFigureEntries("S", dump.figures, datasets).filter((f) => f.datasetId);
      if (new Set(figures.map((f) => f.figure.name)).size < 2) continue;
      counts.projects += 1;
      const n = Math.min(12, figures.length * 2);
      const titled = figures.filter((f) => f.figure.plot_title);
      for (let i = 0; i < n; i++) {
        // half of the pairs open a titled graph first, where the project has one: the fault this pins
        const a = i % 2 && titled.length ? titled[pick(titled.length)] : figures[pick(figures.length)];
        const b = figures[pick(figures.length)];
        counts.pairs += 1;
        if (a.figure.plot_title && !b.figure.plot_title) counts.titleBefore += 1;
        faults.push(...leaks(datasets, figures, [a.id], b.id).map((f) => `${file} ${a.figure.name}/${a.figure.layer} then ${b.figure.name}/${b.figure.layer}: ${f}`));
      }
    }
    writeFileSync(join(DUMPS!, "order-faults.txt"), faults.join("\n"), "utf8");
    writeFileSync(join(DUMPS!, "order-counts.txt"), JSON.stringify({ ...counts, faults: faults.length }), "utf8");
    expect(faults.slice(0, 40)).toEqual([]);
    for (const c of Object.values(counts)) expect(c).toBeGreaterThan(0);
  }, 900_000);
});
