// Pinning panels free on a grid page, and link groups, through the REAL view and store: each toggle is its own undo step, the
// export request carries the pinned panel's rect and the others' cells, a grid page with a stale rect stays a grid page, a
// mixed page numbers its panels by position, and a saved page exports the same way from the Library (buildPageSpecFromDocument).
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exportFigurePage } from "../../../lib/api";
import { createFigureDocument } from "../../../lib/figureDocument";
import { createPageDocument } from "../../../lib/pageDocumentActions";
import { defaultRect } from "../../../lib/pageFreePlace";
import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import FigurePageView from "./FigurePageView";
import { buildPageSpecFromDocument } from "./panelResolve";
import { PAGE_STEP_PREFIX } from "./usePageSession";

vi.mock("../../../lib/api", () => ({
  exportFigurePage: vi.fn().mockResolvedValue(undefined),
  renderFigurePageBlob: vi.fn().mockResolvedValue(new Blob(["png"], { type: "image/png" })),
  fetchBookData: vi.fn(),
}));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));
vi.mock("../../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn().mockResolvedValue(true) }));

const DATA: DataStruct = { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["A"], units: ["u"], metadata: {} };

function win(id: string, title: string): PlotWindow {
  return {
    id, kind: "plot", title, datasetId: "d1", geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 0, winState: "normal",
    view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
    document: createFigureDocument({ id: `figure-${id}`, name: title, datasetId: "d1", view: defaultPlotView() }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    datasets: [{ id: "d1", name: "scan.dat", data: DATA }],
    activeId: "d1", focusedWindowId: "w1",
    plotWindows: [win("w1", "Loop A"), win("w2", "Loop B")],
    figureDocs: [], editableFigures: [], pages: [], history: [], future: [], pageSession: null, pageDocSeed: null, status: "",
  } as never);
});
afterEach(cleanup);

const steps = () => useApp.getState().history.filter((e) => e.label.startsWith(PAGE_STEP_PREFIX)).map((e) => e.label.slice(PAGE_STEP_PREFIX.length));
const undo = () => act(() => useApp.getState().undo());
const pick = (name: string) => fireEvent.click(screen.getAllByTitle("Drag onto a slot, or click to assign").find((e) => e.textContent?.includes(name))!);
const tile = (i: number) => document.querySelector(`[data-slot-index='${i}']`)!;
const select = (i: number) => fireEvent.click(tile(i));
const slots = () => useApp.getState().pageSession!.slots;
const pinBox = (i: number) => screen.getByLabelText(`Pin panel ${i + 1} free`) as HTMLInputElement;
async function exportSpec(n: number) {
  act(() => useApp.setState({ status: "" } as never));
  fireEvent.click(screen.getByRole("button", { name: /^Export/ }));
  await vi.waitFor(() => expect(useApp.getState().status).toBe("exported figure_page.pdf"));
  return vi.mocked(exportFigurePage).mock.calls[n][0];
}

describe("pin free, one panel at a time", () => {
  it("pins one panel at its cell's rect: the export has that rect, the other keeps its cell, and un-pinning restores the grid", async () => {
    render(<FigurePageView />);
    pick("Loop B");
    const grid = await exportSpec(0);
    expect(grid.panels.every((p) => p.page_rect === undefined)).toBe(true);
    expect(grid.width_in).toBeUndefined();

    select(1);
    expect(pinBox(1).checked).toBe(false);
    fireEvent.click(pinBox(1));
    expect(steps().at(-1)).toBe("pin panel");
    expect(slots()[1]).toMatchObject({ pinned: true, rect: defaultRect(1, 1, 2) }); // where its cell stands now
    expect(slots()[0].pinned).toBeUndefined();
    expect(useApp.getState().pageSession!.draft.layout.placement).toBeUndefined(); // the page is still a grid page
    const mixed = await exportSpec(1);
    expect(mixed.panels[0].page_rect).toBeUndefined();
    expect(mixed.panels[1].page_rect).toEqual(defaultRect(1, 1, 2));
    expect(mixed.panels.map((p) => [p.row, p.col])).toEqual([[0, 0], [0, 1]]);
    expect(mixed.width_in).toBeCloseTo(15.24 / 2.54, 6); // the page the window draws
    expect(mixed.height_in).toBeCloseTo(10.16 / 2.54, 6);

    fireEvent.change(screen.getByLabelText("Left"), { target: { value: "55" } }); // its own place now
    expect(slots()[1].rect![0]).toBeCloseTo(0.55, 6);
    fireEvent.click(pinBox(1)); // back to its cell
    expect(steps().at(-1)).toBe("unpin panel");
    expect(slots()[1].pinned).toBeUndefined();
    expect(slots()[1].rect).toBeUndefined();
    const back = await exportSpec(2);
    expect(back.panels.every((p) => p.page_rect === undefined)).toBe(true);
    expect(back.width_in).toBeUndefined();

    undo(); // the un-pin: pinned again with the typed place
    expect(slots()[1]).toMatchObject({ pinned: true });
    expect(slots()[1].rect![0]).toBeCloseTo(0.55, 6);
  });

  it("a grid page that still holds a stale rect stays a grid page until a panel is pinned", async () => {
    render(<FigurePageView />);
    pick("Loop B");
    act(() => useApp.setState((st) => ({ pageSession: { ...st.pageSession!, slots: st.pageSession!.slots.map((s) => ({ ...s, rect: [0.9, 0.9, 0.05, 0.05] as [number, number, number, number] })) } }) as never));
    const spec = await exportSpec(0);
    expect(spec.panels.every((p) => p.page_rect === undefined)).toBe(true);
    expect(spec.width_in).toBeUndefined();
    select(0);
    expect(pinBox(0).checked).toBe(false);
    fireEvent.click(pinBox(0)); // pinning starts at the CELL's rect, not the stale one
    expect(slots()[0].rect).toEqual(defaultRect(0, 1, 2));
  });

  it("on a free page every panel shows pinned and cannot be un-pinned there", () => {
    render(<FigurePageView />);
    pick("Loop B");
    fireEvent.change(screen.getByLabelText("Placement"), { target: { value: "free" } });
    select(0);
    expect(pinBox(0).checked).toBe(true);
    expect(pinBox(0).disabled).toBe(true);
  });

  it("numbers a mixed page by position: a panel pinned low on the page is lettered after the cell panel", () => {
    render(<FigurePageView />);
    pick("Loop B");
    expect(tile(0).textContent).toContain("(a)");
    select(0);
    fireEvent.click(pinBox(0));
    fireEvent.change(screen.getByLabelText("Top"), { target: { value: "40" } }); // below the other panel's plot area
    expect(tile(0).textContent).toContain("(b)");
    expect(tile(1).textContent).toContain("(a)");
  });
});

describe("link groups", () => {
  it("sets a group per panel and axis, one undo step each, and sends it with the panel", async () => {
    render(<FigurePageView />);
    pick("Loop B");
    select(0);
    fireEvent.change(screen.getByLabelText("Link X group"), { target: { value: "A" } });
    select(1);
    fireEvent.change(screen.getByLabelText("Link X group"), { target: { value: "A" } });
    fireEvent.change(screen.getByLabelText("Link Y group"), { target: { value: "B" } });
    expect(steps().slice(-3)).toEqual(["link X group", "link X group", "link Y group"]);
    const spec = await exportSpec(0);
    expect(spec.panels.map((p) => [p.link_x, p.link_y])).toEqual([["A", undefined], ["A", "B"]]);

    fireEvent.change(screen.getByLabelText("Link Y group"), { target: { value: "" } });
    expect(slots()[1].linkY).toBeUndefined();
    undo();
    expect(slots()[1].linkY).toBe("B");
  });

  it("offers one group per panel, past D, up to the format's Z", async () => {
    const ws = ["w1", "w2", "w3", "w4", "w5", "w6", "w7"].map((id, i) => win(id, `Loop ${i + 1}`));
    act(() => useApp.setState({ plotWindows: ws } as never));
    render(<FigurePageView />);
    for (let i = 1; i < 7; i++) pick(`Loop ${i + 1}`);
    select(6);
    const opts = () => Array.from((screen.getByLabelText("Link X group") as HTMLSelectElement).options).map((o) => o.value);
    expect(opts()).toEqual(["", "A", "B", "C", "D", "E", "F", "G"]);
    fireEvent.change(screen.getByLabelText("Link X group"), { target: { value: "G" } });
    expect(slots()[6].linkX).toBe("G");
    expect((await exportSpec(0)).panels[6].link_x).toBe("G");
  });

  it("the page-wide Link X stays: it disables the X group choice (one group of every panel)", () => {
    render(<FigurePageView />);
    pick("Loop B");
    select(0);
    fireEvent.click(screen.getByLabelText("Link X"));
    expect((screen.getByLabelText("Link X group") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText("Link Y group") as HTMLSelectElement).disabled).toBe(false);
  });
});

describe("a saved page exports through the Library the same way", () => {
  it("sends the pinned panel's rect, the page size, and the link groups", async () => {
    const block = (id: string) => ({ id, kind: "table", name: id, rows: [["a", "1"]], header: false, source: { kind: "table-layer", id: `w/${id}`, name: id, revision: "00000000", at: "2026-12-12T00:00:00.000Z" } });
    const doc = createPageDocument({
      id: "p1", name: "Page", rows: 1, cols: 2,
      panels: [
        { figureId: null, label: null, title: null, block: block("b1"), linkX: "A" },
        { figureId: null, label: null, title: null, block: block("b2"), pinned: true, rect: [0.55, 0.1, 0.3, 0.3] },
      ],
    });
    const spec = await buildPageSpecFromDocument(doc, []);
    expect(spec!.panels[0].page_rect).toBeUndefined();
    expect(spec!.panels[0].link_x).toBe("A");
    expect(spec!.panels[1].page_rect).toEqual([0.55, 0.1, 0.3, 0.3]);
    expect(spec!.width_in).toBeCloseTo(15.24 / 2.54, 6);
    const grid = await buildPageSpecFromDocument({ ...doc, panels: doc.panels.map(({ pinned: _p, ...q }) => q) }, []);
    expect(grid!.panels.every((p) => p.page_rect === undefined)).toBe(true); // a stale rect alone changes nothing
    expect(grid!.width_in).toBeUndefined();
  });
});
