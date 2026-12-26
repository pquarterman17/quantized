// Origin's reference lines (F-1560) reach the plot through the real apply (single window), the spatial panel
// resolver (a page of panels, a merged right axis) and the page export wire; the user's own lines stay.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { figureOnHostY } from "../lib/originHostedLayers";
import { barsBeneath } from "../lib/originPanelPairs";
import { mergedRefLines, originRefLines, refLinePatch, refLinesLeftOut } from "../lib/originRefLines";
import { resolveSpatialPanels } from "../lib/originSpatialPanels";
import { sanitizeRefLines } from "../lib/plotviewDecor";
import type { RefLine } from "../lib/plotDecorTypes";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const book: DataStruct = {
  time: [1, 2, 3], values: [[1], [2], [3]], labels: ["B"], units: [""],
  metadata: { origin_book: "Book1", x_column_name: "", origin_column_names: ["B"], column_designations: { A: "X", B: "Y" } },
};
const X_LINE = { axis: "x" as const, value: 2.5, dash: "shortdash" as const, color: "#808080", width: 1 };
const Y_LINE = { axis: "y" as const, value: 1200, dash: "dashed" as const, width: 2 };
const figure = (extra: Partial<OriginFigure>, name = "G"): OriginFigure =>
  ({ name, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 4, y_log: false, n_curves: 0, annotations: [], curves: [{ book: "Book1", x: "", y: "B" }], ...extra }) as OriginFigure;
const entry = (id: string, fig: OriginFigure) => ({ id, stem: "P", datasetId: "d1", siblingIds: ["d1"], figure: fig });
const own: RefLine = { id: "mine", axis: "x", value: 1 };
const ds = (): Dataset => ({ id: "d1", name: "P:Book1", data: book });
const pages = (): RefLine[] => useApp.getState().refLines.filter((r) => r.id.startsWith("figref-"));

beforeEach(() => {
  useApp.setState({
    datasets: [ds()], activeId: null, history: [], future: [], macroSteps: [], refLines: [],
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [entry("lined", figure({ ref_lines: [X_LINE, Y_LINE] })), entry("plain", figure({}, "H"))],
  });
});

describe("originRefLines", () => {
  it("gives each line its axis, value and the look the file states; a line without a colour keeps the plot's ink", () => {
    expect(originRefLines([figure({ ref_lines: [X_LINE, Y_LINE] })], "k")).toEqual([
      { id: "figref-k-0-0", axis: "x", value: 2.5, look: { c: "#808080", w: 1, ds: "shortdash" } },
      { id: "figref-k-0-1", axis: "y", value: 1200, look: { w: 2, ds: "dashed" } },
    ]);
  });

  it("puts the Y lines of a layer drawn on the right axis on y2 and leaves its X lines on the shared X", () => {
    const got = originRefLines([figure({}), figure({ ref_lines: [X_LINE, Y_LINE] })], "k", [0, 1]);
    expect(got.map((r) => r.axis)).toEqual(["x", "y2"]);
  });

  it("draws none for a layer with X and Y exchanged, a line that is not finite or an axis it does not know", () => {
    expect(originRefLines([figure({ ref_lines: [X_LINE], axes_exchanged: true } as never)], "k")).toEqual([]);
    expect(originRefLines([figure({ ref_lines: [{ ...X_LINE, value: Number.NaN }, { ...X_LINE, axis: "z" as never }] })], "k")).toEqual([]);
    expect(originRefLines([figure({})], "k")).toEqual([]);
  });

  it("a hosted layer's Y lines move onto the host's Y with its curves; its X lines stay", () => {
    const host = figure({ y_from: 0, y_to: 10 });
    const hosted = figureOnHostY(host, figure({ y_from: 0, y_to: 100, ref_lines: [X_LINE, { axis: "y", value: 50 }] }));
    expect(hosted.ref_lines).toEqual([X_LINE, { axis: "y", value: 5 }]);
    expect(figureOnHostY(host, figure({}))).not.toHaveProperty("ref_lines");
  });
});

describe("frame lines (axis begin / end)", () => {
  const ends = [{ axis: "x" as const, edge: "to" as const }, { axis: "y" as const, edge: "from" as const }];

  it("keeps which end; the value is only the page's limit, for a release that drops the key", () => {
    expect(originRefLines([figure({ ref_lines: ends, x_to: 1000, y_from: -5 })], "k").map((r) => [r.axis, r.edge, r.value])).toEqual([["x", "to", 1000], ["y", "from", -5]]);
    const host = figure({ y_from: 0, y_to: 10 });
    expect(figureOnHostY(host, figure({ y_from: 0, y_to: 100, ref_lines: ends })).ref_lines).toEqual(ends);
  });

  it("is saved and reopened with its end, and a dragged or typed value makes it the person's own ordinary line", () => {
    useApp.setState({ originFigures: [entry("lined", figure({ ref_lines: ends }))] });
    useApp.getState().applyOriginFigure("lined");
    const lines = useApp.getState().refLines;
    expect(lines.map((r) => r.edge)).toEqual(["to", "from"]);
    expect(sanitizeRefLines(JSON.parse(JSON.stringify(lines)))).toEqual(lines);
    useApp.getState().updateRefLine(lines[0].id, 2.5);
    const [typed] = useApp.getState().refLines;
    expect([typed.value, "edge" in typed, typed.id.startsWith("figref-")]).toEqual([2.5, false, false]);
    useApp.getState().applyOriginFigure("lined"); // the page's own frame line comes back beside it
    expect(useApp.getState().refLines.map((r) => [r.value, r.edge])).toEqual([[2.5, undefined], [4, "to"], [0, "from"]]);
  });
});

describe("lines an apply does not draw", () => {
  const layer = (n: number, extra: Partial<OriginFigure> = {}) => figure({ layer: n, ref_lines: [X_LINE], ...extra });

  it("names every layer whose lines are not on the plot, once", () => {
    const [a, b, c] = [layer(1), layer(2), layer(3)];
    expect(refLinesLeftOut("G", [a, b, c], [a, b])).toBe("G: the reference lines of layer 3 are not drawn");
    expect(refLinesLeftOut("G", [a, b, c], [a])).toBe("G: the reference lines of layer 2, 3 are not drawn");
    const turned = layer(1, { axes_exchanged: true } as never);
    expect(refLinesLeftOut("G", [turned], [turned])).toBe("G: the reference lines of layer 1 are not drawn");
    expect(refLinesLeftOut("G", [a, figure({ layer: 2 })], [a])).toBe("");
  });

  it("an apply of a turned page says so", () => {
    useApp.setState({ originFigures: [entry("turned", figure({ ref_lines: [X_LINE], axes_exchanged: true } as never))], toasts: [] } as never);
    useToasts.setState({ toasts: [] });
    useApp.getState().applyOriginFigure("turned");
    expect(useToasts.getState().toasts.map((t) => t.msg)).toContain("G: the reference lines of layer 1 are not drawn");
  });
});

describe("refLinePatch", () => {
  const page: RefLine = { id: "figref-k-0-0", axis: "y", value: 2 };
  it("writes no key when the page draws no line and none of an earlier apply is left", () => {
    expect(refLinePatch([], [], false)).toEqual({});
    expect(refLinePatch([own], [], true)).toEqual({});
    expect(refLinePatch([own], [], false)).toEqual({}); // the apply itself clears the old view's lines
  });
  it("swaps the page's own lines over the same page and starts from them over another view", () => {
    expect(refLinePatch([own, { ...page, value: 9 }], [page], true)).toEqual({ refLines: [own, page] });
    expect(refLinePatch([own, page], [], true)).toEqual({ refLines: [own] });
    expect(refLinePatch([own], [page], false)).toEqual({ refLines: [page] });
  });
  it("a page without reference lines leaves the store's list itself untouched", () => {
    const before = useApp.getState().refLines;
    useApp.getState().applyOriginFigure("plain");
    expect(useApp.getState().refLines).toBe(before);
  });
});

describe("applyOriginFigure: reference lines", () => {
  it("draws the page's lines beside the user's own; a re-apply does not double them and another page has none of them", () => {
    useApp.getState().applyOriginFigure("lined");
    expect(pages().map((r) => [r.axis, r.value, r.look?.ds])).toEqual([["x", 2.5, "shortdash"], ["y", 1200, "dashed"]]);
    useApp.setState({ refLines: [...useApp.getState().refLines, own] }); // the user adds a line of their own on this plot
    useApp.getState().applyOriginFigure("lined");
    expect(pages()).toHaveLength(2);
    expect(useApp.getState().refLines[0]).toEqual(own);
    useApp.getState().applyOriginFigure("plain"); // another page starts from its own objects, as notes and bands do
    expect(useApp.getState().refLines).toEqual([]);
  });

  it("the lines pass the workspace sanitizer unchanged, undo removes the apply and redo restores it", () => {
    useApp.getState().applyOriginFigure("lined");
    const lines = useApp.getState().refLines;
    expect(sanitizeRefLines(JSON.parse(JSON.stringify(lines)))).toEqual(lines);
    useApp.getState().undo();
    expect(pages()).toEqual([]);
    useApp.getState().redo();
    expect(useApp.getState().refLines).toEqual(lines);
  });
});

describe("applyOriginFigure: a page applied over another page that had lines", () => {
  it("draws its own lines (the old page's are cleared first, never the new page's)", () => {
    useApp.setState({ originFigures: [entry("lined", figure({ ref_lines: [X_LINE] })), entry("other", figure({ ref_lines: [Y_LINE] }, "H"))] });
    useApp.getState().applyOriginFigure("lined");
    useApp.getState().applyOriginFigure("other");
    expect(useApp.getState().refLines.map((r) => [r.id, r.axis, r.value])).toEqual([["figref-other-0-0", "y", 1200]]);
  });
});

describe("a page of panels: reference lines", () => {
  const a = () => ({ ...entry("a", figure({ ref_lines: [Y_LINE], frame: { left: 0, top: 0, right: 100, bottom: 40 } })), layer: 1 });
  const b = () => ({ ...entry("b", figure({ x_from: 0, x_to: 40, frame: { left: 0, top: 50, right: 100, bottom: 90 } })), layer: 2 });

  it("each panel carries the lines of its own layer; a panel without lines has no key", () => {
    const res = resolveSpatialPanels([a(), b()] as never, [ds()]);
    expect(res?.panels[0].refLines).toEqual([{ id: "figref-a-0-0", axis: "y", value: 1200, look: { w: 2, ds: "dashed" } }]);
    expect(res?.panels[1]).not.toHaveProperty("refLines");
  });

  it("applying the page clears the lines of the page before it; over the same page the user's own line stays (F-1613)", () => {
    useApp.setState({ originFigures: [entry("lined", figure({ ref_lines: [X_LINE] })), { ...a(), figure: { ...a().figure, name: "Page", layer: 1 } }, { ...b(), figure: { ...b().figure, name: "Page", layer: 2 } }] });
    useApp.getState().applyOriginFigure("lined");
    expect(pages()).toHaveLength(1);
    useApp.setState({ refLines: [...useApp.getState().refLines, own] });
    useApp.getState().applyOriginFigure("a");
    expect(useApp.getState().composition?.kind).toBe("spatial");
    expect(useApp.getState().refLines).toEqual([]); // another page starts from its own objects, as on a single plot
    useApp.setState({ refLines: [own] });
    useApp.getState().applyOriginFigure("a");
    expect(useApp.getState().refLines).toEqual([own]);
  });

  it("a layer merged as the right axis puts its Y lines on y2", () => {
    const host: RefLine[] = [{ id: "h", axis: "y", value: 1 }];
    const right: RefLine[] = [{ id: "r1", axis: "y", value: 2 }, { id: "r2", axis: "x", value: 3 }];
    expect(mergedRefLines(host, right).refLines?.map((r) => [r.id, r.axis])).toEqual([["h", "y"], ["r1", "y2"], ["r2", "x"]]);
    expect(mergedRefLines(undefined, undefined)).toEqual({});
  });
});

describe("a split layer's bars", () => {
  const half = (extra: Partial<OriginFigure> = {}) =>
    figure({ second_y_pair: true, bars_beneath_lines: true, curves: [{ book: "Book1", x: "", y: "B", plotType: "column" }], ...extra });

  it("are plotted first where Origin lists them before the lines, so lines lie over them on screen and in the export", () => {
    expect(barsBeneath([0, 1, 2, 3], [2, 3], half())).toEqual([2, 3, 0, 1]);
    expect(barsBeneath([0, 1, 2], [2], half({ bars_beneath_lines: undefined }))).toEqual([0, 1, 2]); // the order not proven
    expect(barsBeneath([0, 1, 2], [2], half({ second_y_pair: undefined }))).toEqual([0, 1, 2]); // a second layer lies over the first
    expect(barsBeneath([0, 1, 2], [2], half({ curves: [{ book: "Book1", x: "", y: "B" }] }))).toEqual([0, 1, 2]); // a line on Y2
  });
});
