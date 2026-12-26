// A page that cannot be opened says why, and the plot that was on screen is not touched. SOP_meas `Graph47`
// (18 layers, every curve left out because its sheet is not proven) did nothing at all on a Library open.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import FigureRow from "../components/Library/FigureRow";
import { originNotOpenedMessage } from "./originApplyNotOpened";
import type { OriginFigureEntry } from "../lib/originFigures";
import type { Dataset } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";
import { pageOpened } from "../test/pageOpened";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const ds: Dataset = {
  id: "d1", name: "Book1",
  data: { time: [1, 2], values: [[10], [11]], labels: ["b"], units: [""], metadata: {} },
};
const layer = (n: number, omitted: number, extra: Record<string, unknown> = {}): OriginFigureEntry => ({
  id: `p${n}`, stem: "SOP", datasetId: null, siblingIds: ["page"],
  figure: {
    name: "Graph47", layer: n, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: omitted,
    annotations: [], curves: [],
    curve_sheet_omitted: Array.from({ length: omitted }, () => ({ book: "B", x: "", y: "C", recorded: "", reason: "sheet_unknown" })),
    ...extra,
  } as OriginFigureEntry["figure"],
});
const page = [layer(1, 7), layer(2, 11)];
const preview = { format: "png", mime: "image/png", width: 4, height: 4, sha256: "a".repeat(64), data: "iVBORw0KGgo=" } as never;
const msgs = () => useToasts.getState().toasts.map((t) => t.msg).join("\n");

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  useApp.setState({ datasets: [ds], activeId: "d1", xKey: 0, yKeys: [0], hiddenChannels: [], originFigures: page, history: [], future: [] });
});

describe("the message", () => {
  it("names the page, counts the curves over the whole layer family, and says what can be done", () => {
    const m = originNotOpenedMessage(page[0], page);
    expect(m).toContain("Graph47 was not opened");
    expect(m).toContain("18 curves of its 2 layers have no proven data sheet");
    expect(m).toContain("is the one before, not this page");
    expect(m).toContain("Recover…");
    expect(m).not.toContain("▣"); // no saved picture, so none is promised
  });

  it("offers the saved picture only when the page has one", () => {
    const withPic = [layer(1, 1, { saved_preview: preview })];
    expect(originNotOpenedMessage(withPic[0], withPic)).toContain("▣ shows Origin's saved picture");
  });

  it("singular wording, and a page with no left-out curve names its missing source", () => {
    const one = [layer(1, 1)];
    expect(originNotOpenedMessage(one[0], one)).toContain("1 curve of its 1 layer has no proven data sheet");
    const bare = [layer(1, 0, { source_hint: "Book9" })];
    expect(originNotOpenedMessage(bare[0], bare)).toContain('its data sheet ("Book9") is not among the imported books');
  });

  it("a page of 3D plots says so: it is not a sheet that is missing", () => {
    const of = (reason: string, y: string) => ({ book: "B", x: "A", y, recorded: "", reason });
    const three = [layer(1, 0, { curve_sheet_omitted: [of("plot_3d_not_drawn", "C"), of("plot_3d_not_drawn", "D")] })];
    const m = originNotOpenedMessage(three[0], three);
    expect(m).toContain("B column C (X A): Origin draws it as a 3D plot, which this app does not draw (and 1 more curve).");
    expect(m).not.toContain("proven data sheet");
  });

  it("names the color maps of the page, which open from their own rows", () => {
    const maps = [layer(1, 1), { ...layer(2, 0, { map: {} }), datasetId: "d1" }, { ...layer(3, 0, { map: {} }), datasetId: "d1" }];
    expect(originNotOpenedMessage(maps[0], maps)).toContain("Layers 2 and 3 are color maps: open their own rows under this graph.");
  });

  it("a page of function plots only says that", () => {
    const f = [layer(1, 0, { curves: [{ book: "", x: "", y: "F1", function: { formula: "x", x: [0, 1], y: [0, 1] } }] })];
    expect(originNotOpenedMessage(f[0], f)).toContain("it plots only functions (y = f(x))");
  });
});

describe("applyOriginFigure on a page with no bound sheet", () => {
  it("reports in the status line and a toast, and leaves the plot on screen alone", () => {
    useApp.getState().applyOriginFigure("p1");
    const s = useApp.getState();
    expect(s.status).toContain("Graph47 was not opened");
    expect(s.statusDanger).toBe(s.status);
    expect(msgs()).toContain("18 curves of its 2 layers");
    expect([s.activeId, s.yKeys, s.composition]).toEqual(["d1", [0], null]);
  });

  it("negative control: a page whose first layer is bound opens as before, with no refusal", () => {
    useApp.setState({ originFigures: [{ ...page[0], datasetId: "d1", siblingIds: ["d1"], figure: { ...page[0].figure, curves: [{ book: "Book1", x: "", y: "b" }], curve_sheet_omitted: [] } }] });
    useApp.getState().applyOriginFigure("p1");
    expect(msgs()).not.toContain("was not opened");
  });
});

describe("through the Library row the user double-clicks", () => {
  it("the double-click on an unopenable page row says why", async () => {
    render(<FigureRow entry={page[0]} treeMode page={{ key: "origin-figure:p1", name: "Graph47", layers: 2, expanded: false, onToggle: () => {} }} />);
    fireEvent.doubleClick(screen.getByTitle("Recovered Origin graph").closest("button")!);
    await pageOpened();
    expect(msgs()).toContain("Graph47 was not opened");
    expect(useApp.getState().yKeys).toEqual([0]);
  });
});
