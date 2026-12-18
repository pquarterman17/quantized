// The Curve Fit results table dragged from its grip onto a graph: the same table the button adds, at the drop point,
// one undo step, a snapshot that "Update table" still finds, and a document marker while the drag goes (the plot
// windows' "drop here" highlight reads it). Real stores and the real graph drop; only the pointer geometry is stubbed.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { singleFitTable } from "../../lib/fitTableLayer";
import { lastFitTable } from "../../store/fitTableAdd";
import { useApp } from "../../store/useApp";
import { FIT_TABLE_DND } from "../Library/dnd";
import FitTableControls from "../workshops/curvefit/FitTableControls";
import { dropOntoGraph, isLibraryDrag } from "./graphDrop";

const RESULT = { params: [1.5, 20], errors: [0.1, 0.5], R2: 0.99, chiSqRed: 1.1, chiSq: 10, nPoints: 40 } as never;
const build = (want: Parameters<typeof singleFitTable>[2]) => singleFitTable(["A", "x0"], RESULT, want);
const dt = (types: string[] = [FIT_TABLE_DND]) => {
  const store = new Map<string, string>();
  return { types, setData: (k: string, v: string) => { store.set(k, v); }, getData: (k: string) => store.get(k) ?? "", effectAllowed: "" } as unknown as DataTransfer;
};

let over: HTMLElement;
beforeEach(() => {
  lastFitTable.clear();
  useApp.setState({ layers: [], history: [], future: [], status: "" });
  const stage = document.body.appendChild(document.createElement("div"));
  stage.className = "qzk-stage";
  over = stage.appendChild(document.createElement("div"));
  over.className = "u-over";
  over.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 300, right: 500, bottom: 350, x: 100, y: 50, toJSON: () => ({}) });
  document.elementFromPoint = () => over;
});
afterEach(() => { document.body.innerHTML = ""; });

describe("dragging the fit results table onto a graph", () => {
  it("the graph drop accepts it, marks the document while it goes and adds the table at the drop point as one undo step", async () => {
    render(<FitTableControls sourceKey="single:d1" build={build} />);
    expect(isLibraryDrag([FIT_TABLE_DND])).toBe(true);
    const grip = screen.getByTestId("fit-table-grip");
    const transfer = dt();
    fireEvent.dragStart(grip, { dataTransfer: transfer });
    expect(document.documentElement.dataset.qzDrag).toBe("fit-table");
    expect(transfer.getData(FIT_TABLE_DND)).toBe("single:d1");
    document.dispatchEvent(new MouseEvent("dragover", { clientX: 200, clientY: 125 }));
    act(() => dropOntoGraph("d1", transfer));
    const layers = useApp.getState().layers;
    expect(layers).toHaveLength(1);
    const [t] = layers;
    expect(t.kind).toBe("table");
    expect(t.at[0]).toBeCloseTo(0.25, 5); // (200 - 100) / 400
    expect(t.at[1]).toBeCloseTo(0.25, 5); // (125 - 50) / 300
    expect(t.kind === "table" && t.rows.map((r) => r[0])).toEqual(["Parameter", "A", "x0", "R²", "Reduced χ²"]); // what the button writes
    expect(useApp.getState().history).toHaveLength(1);
    expect(lastFitTable.get("single:d1")?.layerId).toBe(t.id); // "Update table" finds it, as after the button
    expect(await screen.findByRole("button", { name: "Update table" })).toBeTruthy();
    fireEvent.dragEnd(grip);
    expect(document.documentElement.dataset.qzDrag).toBeUndefined();
    act(() => useApp.getState().undo());
    expect(useApp.getState().layers).toHaveLength(0);
  });

  it("a drop near an edge keeps the table inside the plot; a drop after the drag ended adds nothing", () => {
    render(<FitTableControls sourceKey="single:d1" build={build} />);
    const grip = screen.getByTestId("fit-table-grip");
    const transfer = dt();
    fireEvent.dragStart(grip, { dataTransfer: transfer });
    document.dispatchEvent(new MouseEvent("dragover", { clientX: 499, clientY: 349 }));
    act(() => dropOntoGraph("d1", transfer));
    const [t] = useApp.getState().layers;
    expect(t.at[0] + t.at[2]).toBeLessThanOrEqual(1 + 1e-9);
    expect(t.at[1] + t.at[3]).toBeLessThanOrEqual(1 + 1e-9);
    fireEvent.dragEnd(grip);
    act(() => dropOntoGraph("d1", dt()));
    expect(useApp.getState().layers).toHaveLength(1);
  });

  it("the dropped table and the button's are the same size in px: sized to the text, not to a share of a big plot", () => {
    const x = Array.from({ length: 20 }, (_, i) => i);
    render(<FitTableControls sourceKey="single:d1" build={build} data={{ x, y: x.map((v) => v * v) }} />);
    const grip = screen.getByTestId("fit-table-grip");
    const transfer = dt();
    fireEvent.dragStart(grip, { dataTransfer: transfer });
    document.dispatchEvent(new MouseEvent("dragover", { clientX: 150, clientY: 80 }));
    act(() => dropOntoGraph("d1", transfer));
    fireEvent.dragEnd(grip);
    fireEvent.click(screen.getByRole("button", { name: "Add results table to graph" }));
    const [dropped, button] = useApp.getState().layers;
    expect(dropped.at[2] * 400).toBeCloseTo(button.at[2] * 400, 5);
    expect(dropped.at[3] * 300).toBeCloseTo(button.at[3] * 300, 5);
    expect(dropped.at[2] * 400).toBeLessThanOrEqual(0.6 * 400);
    expect(dropped.at[3] * 300).toBeCloseTo(5 * 18, 5); // five rows, one text row tall each
    expect(dropped.at[0]).toBeCloseTo(50 / 400, 5); // anchored at the drop point
  });

  it("the button still adds the table by itself", () => {
    render(<FitTableControls sourceKey="single:d1" build={build} />);
    vi.spyOn(console, "error").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Add results table to graph" }));
    expect(useApp.getState().layers).toHaveLength(1);
  });
});
