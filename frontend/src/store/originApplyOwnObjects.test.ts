// Pass 30 W3 (review): re-applying a page keeps the user's own notes, shades, shapes and reference lines, but ONLY over the
// page the window already shows; over any other page or a plain plot an apply starts from the page's own objects. Every case
// goes through the real `applyOriginFigure` and, where it matters, the real undo/redo.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetPagesShown } from "../lib/originSamePage";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const book: DataStruct = {
  time: [1, 2, 3], values: [[1], [2], [3]], labels: ["B"], units: [""],
  metadata: { origin_book: "Book1", x_column_name: "", origin_column_names: ["B"], column_designations: { A: "X", B: "Y" } },
};
const figure = (name: string, marks: string[] = []): OriginFigure =>
  ({ name, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 4, y_log: false, n_curves: 0, annotations: [],
     curves: [{ book: "Book1", x: "", y: "B" }], annotation_marks: marks.map((text) => ({ text, x: 1, y: 2 })) }) as OriginFigure;
const entry = (id: string, fig: OriginFigure, extra: object = {}, stem = "P", datasetId = "d1") => ({ id, stem, datasetId, siblingIds: [datasetId], figure: fig, ...extra });
const ds = (id = "d1"): Dataset => ({ id, name: `${id}:Book1`, data: book });
const MINE = { id: "ann-mine", x: 3, y: 3, text: "MYNOTE" };
const SHADE = { id: "shade-mine", x1: 0, x2: 1, y1: 0, y2: 1, fill: "#336699" };
const LINE = { id: "shape-mine", kind: "line" as const, x1: 0, y1: 0, x2: 1, y2: 1 };
const REF = { id: "ref-mine", axis: "x" as const, value: 2 } as never;
const texts = () => useApp.getState().annotations.map((a) => a.text).sort();
const own = () => useApp.setState({ annotations: [...useApp.getState().annotations, MINE], regionShades: [SHADE], shapes: [LINE], refLines: [REF] });
const gone = () => {
  const s = useApp.getState();
  expect(s.annotations.some((a) => a.id === MINE.id)).toBe(false);
  expect(s.regionShades.some((r) => r.id === SHADE.id)).toBe(false);
  expect(s.shapes.some((x) => x.id === LINE.id)).toBe(false);
  expect(s.refLines).toEqual([]);
};
const kept = () => {
  const s = useApp.getState();
  expect(s.annotations.some((a) => a.id === MINE.id)).toBe(true);
  expect(s.regionShades.some((r) => r.id === SHADE.id)).toBe(true);
  expect(s.shapes.some((x) => x.id === LINE.id)).toBe(true);
  expect(s.refLines).toHaveLength(1);
};

beforeEach(() => {
  forgetPagesShown();
  useApp.setState({
    datasets: [ds()], activeId: "d1", history: [], future: [], macroSteps: [],
    annotations: [], regionShades: [], shapes: [], refLines: [],
    plotWindows: [mainWindow("d1", "w1")], focusedWindowId: "w1",
    originFigures: [
      entry("fa", figure("GA", ["page A note"])), entry("fb", figure("GB", ["page B note"])),
      // two layers of ONE Origin window (same stem, name and sheet): the same page
      entry("l1", figure("GL", ["layer 1 note"]), { layer: 1 }), entry("l2", figure("GL", ["layer 2 note"]), { layer: 2 }),
      // the same name in ANOTHER project (another stem and sheet)
      entry("xa", figure("GA", ["other project note"]), {}, "Q", "d2"),
    ] as never,
  });
});
const apply = (id: string) => useApp.getState().applyOriginFigure(id);

describe("the same page again", () => {
  it("keeps notes, shades, shapes and reference lines, and brings the page's own back", () => {
    apply("fa");
    own();
    useApp.setState({ annotations: useApp.getState().annotations.map((a) => (a.id.startsWith("figann-") ? { ...a, text: "edited" } : a)) });
    apply("fa");
    kept();
    expect(texts()).toEqual(["MYNOTE", "page A note"]);
  });
  it("after the window's record is lost (a reopened .dwk), the page's own objects still say it is the same page", () => {
    apply("fa");
    own();
    forgetPagesShown();
    apply("fa");
    kept();
  });
  it("a page with NO objects of its own is still recognised through the window's record", () => {
    useApp.setState({ originFigures: [entry("fz", figure("GZ"))] as never });
    apply("fz");
    own();
    apply("fz");
    kept();
  });
});

describe("any other view", () => {
  it("another page in the same window starts from that page's own objects", () => {
    apply("fa");
    own();
    apply("fb");
    gone();
    expect(texts()).toEqual(["page B note"]);
  });
  it("a plain plot with the user's own objects, then a page, starts from the page's own", () => {
    own();
    apply("fa");
    gone();
    expect(texts()).toEqual(["page A note"]);
  });
  it("the same page name in another project is another page", () => {
    useApp.setState({ datasets: [ds(), ds("d2")] });
    apply("fa");
    own();
    apply("xa");
    gone();
    expect(texts()).toEqual(["other project note"]);
  });
});

describe("another layer of the same Origin window", () => {
  it("keeps the user's objects (it is the same page)", () => {
    apply("l1");
    own();
    apply("l2");
    kept();
  });
});

describe("undo and redo", () => {
  it("undo of an apply over another page gives the first page and the user's objects back; redo repeats it", () => {
    apply("fa");
    own();
    apply("fb");
    gone();
    useApp.getState().undo();
    kept();
    expect(texts()).toEqual(["MYNOTE", "page A note"]);
    useApp.getState().redo();
    gone();
  });
  it("undo of a same-page re-apply restores the edited page note and keeps the user's", () => {
    apply("fa");
    own();
    apply("fa");
    useApp.getState().undo();
    kept();
  });
  it("after an undo the same page is still recognised: the next apply keeps the user's objects", () => {
    apply("fa");
    own();
    apply("fb");
    useApp.getState().undo();
    apply("fa");
    kept();
  });
});
