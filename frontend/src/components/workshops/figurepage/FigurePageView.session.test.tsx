// The Figure Page window through the REAL view and the REAL store: every edit is its own step of the app's undo history
// (usePageSession.ts), restored by the same undo/redo the Edit menu and Ctrl+Z run; a typed value folds into one step; a closed
// window's steps never reach the next one; a page seeded without gap values shows empty "auto" fields, never "undefined".
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exportFigurePage } from "../../../lib/api";
import { createFigureDocument } from "../../../lib/figureDocument";
import { createPageDocument } from "../../../lib/pageDocumentActions";
import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import FigurePageView from "./FigurePageView";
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
    activeId: "d1",
    focusedWindowId: "w1",
    plotWindows: [win("w1", "Loop A"), win("w2", "Loop B")],
    figureDocs: [], editableFigures: [], pages: [], history: [], future: [], pageSession: null, pageDocSeed: null, status: "",
  } as never);
});
afterEach(cleanup);

const steps = () => useApp.getState().history.filter((e) => e.label.startsWith(PAGE_STEP_PREFIX)).map((e) => e.label);
const undo = () => act(() => useApp.getState().undo());
const redo = () => act(() => useApp.getState().redo());
const rowsField = () => screen.getByLabelText("Grid (rows × cols)") as HTMLInputElement;
const rowGap = () => screen.getByLabelText("Row / col gap") as HTMLInputElement;
const labelFormat = () => screen.getByLabelText("Panel labels") as HTMLSelectElement;
const pick = (name: string) => fireEvent.click(screen.getAllByTitle("Drag onto a slot, or click to assign").find((e) => e.textContent?.includes(name))!);
const slotNames = () => Array.from(document.querySelectorAll("[data-slot-index]")).map((e) => e.textContent ?? "");

describe("Figure Page session undo", () => {
  it("makes each edit its own undo step: three edits, three undos, then redo", () => {
    render(<FigurePageView />);
    expect(rowsField().value).toBe("1");
    fireEvent.change(rowsField(), { target: { value: "2" } }); // 1: the grid
    fireEvent.change(labelFormat(), { target: { value: "A)" } }); // 2: the panel labels
    pick("Loop B"); // 3: a second panel
    expect(steps()).toEqual([`${PAGE_STEP_PREFIX}grid`, `${PAGE_STEP_PREFIX}panel label format`, `${PAGE_STEP_PREFIX}assign panel`]);
    expect(slotNames().join("|")).toMatch(/Loop A.*Loop B/);

    undo(); // the second panel is gone, the labels and the grid stay
    expect(slotNames().join("|")).not.toMatch(/Loop B/);
    expect(labelFormat().value).toBe("A)");
    expect(rowsField().value).toBe("2");
    undo(); // labels back
    expect(labelFormat().value).toBe("(a)");
    expect(rowsField().value).toBe("2");
    undo(); // grid back
    expect(rowsField().value).toBe("1");
    expect(steps()).toEqual([]);

    redo();
    expect(rowsField().value).toBe("2");
    redo();
    expect(labelFormat().value).toBe("A)");
    redo();
    expect(slotNames().join("|")).toMatch(/Loop B/);
  });

  it("folds typing in one field into one step, and a blur ends the run", () => {
    render(<FigurePageView />);
    for (const v of ["0", "0.", "0.2"]) fireEvent.change(rowGap(), { target: { value: v } });
    expect(steps()).toEqual([`${PAGE_STEP_PREFIX}layout rowGap`]);
    expect(useApp.getState().pageSession?.draft.layout.rowGap).toBe(0.2);
    fireEvent.blur(rowGap());
    fireEvent.change(rowGap(), { target: { value: "0.3" } });
    expect(steps()).toHaveLength(2);
    undo();
    expect(rowGap().value).toBe("0.2");
    undo();
    expect(rowGap().value).toBe("");
  });

  it("takes Ctrl+Z / Ctrl+Y inside a field when the step on top is this window's, and leaves the box alone otherwise", () => {
    render(<FigurePageView />);
    // nothing of this window's on the stack: the browser keeps the text undo
    const idle = fireEvent.keyDown(rowGap(), { key: "z", ctrlKey: true });
    expect(idle).toBe(true);
    fireEvent.change(rowGap(), { target: { value: "0.4" } });
    expect(fireEvent.keyDown(rowGap(), { key: "z", ctrlKey: true })).toBe(false); // taken: preventDefault
    expect(rowGap().value).toBe("");
    fireEvent.keyDown(rowGap(), { key: "y", ctrlKey: true });
    expect(rowGap().value).toBe("0.4");
  });

  it("records nothing for an edit that changes nothing", () => {
    render(<FigurePageView />);
    fireEvent.change(rowsField(), { target: { value: "1" } });
    fireEvent.change(labelFormat(), { target: { value: "(a)" } });
    expect(steps()).toEqual([]);
  });

  it("keeps the history coherent across close and reopen: a closed window's steps are dropped and never reach the next page", () => {
    const first = render(<FigurePageView />);
    fireEvent.change(rowsField(), { target: { value: "3" } });
    fireEvent.change(labelFormat(), { target: { value: "A)" } });
    expect(steps()).toHaveLength(2);
    // an unrelated project edit made while the window was open keeps its own step
    act(() => useApp.getState().recordHistory("rename dataset"));
    first.unmount();
    expect(useApp.getState().pageSession).toBeNull();
    // closing drops the window's steps (they would pop without changing anything visible); the project's own step stays
    expect(steps()).toEqual([]);
    expect(useApp.getState().history.map((e) => e.label)).toEqual(["rename dataset"]);
    undo();
    expect(useApp.getState().pageSession).toBeNull();
    redo();
    expect(useApp.getState().pageSession).toBeNull();
    act(() => useApp.getState().recordHistory("rename dataset")); // back to one unrelated step under the reopened window
    undo(); undo();

    // reopened: a fresh session; its own steps undo normally, the old steps do not touch it
    render(<FigurePageView />);
    expect(rowsField().value).toBe("1");
    fireEvent.change(labelFormat(), { target: { value: "a." } });
    fireEvent.change(rowsField(), { target: { value: "2" } });
    undo();
    expect(rowsField().value).toBe("1");
    expect(labelFormat().value).toBe("a.");
    undo();
    expect(labelFormat().value).toBe("(a)");
    expect(steps()).toEqual([]); // nothing of the closed window is left to undo
    expect(labelFormat().value).toBe("(a)");
    expect(rowsField().value).toBe("1");
  });

  it("opening a saved page from the Library starts a new undo scope", () => {
    render(<FigurePageView />);
    fireEvent.change(rowsField(), { target: { value: "2" } });
    const page = createPageDocument({ id: "page-1", name: "Saved", rows: 1, cols: 3 });
    act(() => useApp.setState({ pages: [page], pageDocSeed: structuredClone(page) } as never));
    expect(rowsField().value).toBe("1");
    undo(); // the step of the page that was replaced: no effect on this one
    expect(useApp.getState().pageSession?.draft.id).toBe("page-1");
    expect(useApp.getState().pageSession?.draft.cols).toBe(3);
  });

  it("Save is its own step, and undoing it restores the page that was saved over", () => {
    act(() => useApp.setState({ focusedWindowId: null } as never)); // an empty page: nothing unsaved to refuse the save
    render(<FigurePageView />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(useApp.getState().pages).toHaveLength(1);
    fireEvent.change(rowsField(), { target: { value: "2" } });
    undo();
    expect(rowsField().value).toBe("1");
    undo(); // the save
    expect(useApp.getState().pages).toHaveLength(0);
  });
});

describe("Figure Page gap fields", () => {
  it("shows an empty auto field, never the text 'undefined', for a page seeded without gap values", () => {
    const seed = createPageDocument({ id: "page-nogap", name: "No gaps", rows: 1, cols: 2 });
    seed.layout = { linkX: true, linkY: false, alignLabels: false, resizeMode: "tight" } as never; // a builder that never wrote the gaps
    act(() => useApp.setState({ pages: [seed], pageDocSeed: structuredClone(seed), figurePageOpen: true } as never));
    render(<FigurePageView />);
    expect(rowGap().value).toBe("");
    expect((screen.getByLabelText("Column gap") as HTMLInputElement).value).toBe("");
    expect(document.body.textContent).not.toContain("undefined");
    expect(useApp.getState().pageSession?.draft.layout).toMatchObject({ rowGap: null, colGap: null, linkX: true, resizeMode: "tight" });
  });
});

describe("Figure Page free placement", () => {
  it("is an option: the default stays the grid, free pins each panel and exports page_rect at the page's own size", async () => {
    render(<FigurePageView />);
    expect((screen.getByLabelText("Placement") as HTMLSelectElement).value).toBe("grid");
    pick("Loop B");
    fireEvent.click(screen.getByRole("button", { name: /^Export/ }));
    await vi.waitFor(() => expect(useApp.getState().status).toBe("exported figure_page.pdf"));
    const gridSpec = vi.mocked(exportFigurePage).mock.calls[0][0];
    expect(gridSpec.panels.every((p) => p.page_rect === undefined)).toBe(true);
    expect(gridSpec.width_in).toBeUndefined();

    fireEvent.change(screen.getByLabelText("Placement"), { target: { value: "free" } });
    expect(steps().at(-1)).toBe(`${PAGE_STEP_PREFIX}free placement`);
    const s = useApp.getState().pageSession!;
    expect(s.draft.layout.placement).toBe("free");
    expect(s.slots.every((slot) => !slot.source || slot.rect)).toBe(true);

    // move panel (a) by typing its Left: one step; the export carries exactly that rect
    fireEvent.click(document.querySelector("[data-slot-index='0']")!);
    fireEvent.change(screen.getByLabelText("Left"), { target: { value: "30" } });
    expect(useApp.getState().pageSession!.slots[0].rect![0]).toBeCloseTo(0.3, 6);
    act(() => useApp.setState({ status: "" } as never));
    fireEvent.click(screen.getByRole("button", { name: /^Export/ }));
    await vi.waitFor(() => expect(useApp.getState().status).toBe("exported figure_page.pdf"));
    const free = vi.mocked(exportFigurePage).mock.calls[1][0];
    expect(free.panels[0].page_rect![0]).toBeCloseTo(0.3, 6);
    expect(free.panels[1].page_rect).toBeDefined();
    // the box the user moved is theirs (kept exactly); the one nobody touched is the app's default, which the export may fit to its text
    expect(free.panels[0].rect_auto).toBeUndefined();
    expect(free.panels[1].rect_auto).toBe(true);
    expect(useApp.getState().pageSession!.slots[0].rectAuto).toBeUndefined();
    expect(useApp.getState().pageSession!.slots[1].rectAuto).toBe(true);
    expect(free.width_in).toBeCloseTo(15.24 / 2.54, 6); // the default style's own page: 1 row high
    expect(free.height_in).toBeCloseTo(10.16 / 2.54, 6);

    undo(); // the move
    expect(useApp.getState().pageSession!.slots[0].rect![0]).not.toBeCloseTo(0.3, 3);
    undo(); // free placement itself
    expect(useApp.getState().pageSession!.draft.layout.placement).toBeUndefined();
    expect((screen.getByLabelText("Placement") as HTMLSelectElement).value).toBe("grid");
  });

  it("refuses a rect the export would refuse, in the field, without a step", () => {
    render(<FigurePageView />);
    fireEvent.change(screen.getByLabelText("Placement"), { target: { value: "free" } });
    fireEvent.click(document.querySelector("[data-slot-index='0']")!);
    const before = steps().length;
    fireEvent.change(screen.getByLabelText("Width"), { target: { value: "0" } });
    expect(screen.getByRole("alert").textContent).toMatch(/Not applied/);
    expect(steps()).toHaveLength(before);
  });
});
