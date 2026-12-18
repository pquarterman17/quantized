// With the results table on the graph the fit label prints only the equation and
// R² (the parameters are in the table); with it off the label is unchanged. Through
// the real controls: Add to graph, Add results table to graph, and the store's undo.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { singleFitTable } from "../../../lib/fitTableLayer";
import { resetFitAnnotationLinks } from "../../../store/fitAnnotationLinks";
import { resetFitTables } from "../../../store/fitTableLinks";
import { useApp } from "../../../store/useApp";
import FitAnnotationSection from "./FitAnnotationSection";
import FitTableControls from "./FitTableControls";

const result = { params: [2, 0.5], errors: [0.1, 0.01], R2: 0.99, chiSqRed: 1.1, chiSq: 5, nPoints: 9, nFree: 2 };
const input = { model: "Linear", names: ["m", "b"], result, xUnit: "", yUnit: "" };
const xs = Array.from({ length: 30 }, (_, i) => i);
const ys = xs.map((x) => 2 * x + 1);

function ui() {
  return (
    <>
      <FitAnnotationSection fitId="d1:0:Linear" input={input} stale={false} data={{ x: xs, y: ys }} tableKey="single:d1" />
      <FitTableControls sourceKey="single:d1" data={{ x: xs, y: ys }} build={(want) => singleFitTable(["m", "b"], result, want)} />
    </>
  );
}
const label = () => useApp.getState().annotations[0]!.text;

beforeEach(() => {
  resetFitAnnotationLinks();
  resetFitTables();
  useApp.setState({ annotations: [], layers: [], history: [], future: [] });
});

describe("fit label with and without the results table", () => {
  it("table off: the label carries the parameters, R² and the equation", () => {
    render(ui());
    fireEvent.click(screen.getByText("Result on graph"));
    fireEvent.click(screen.getByRole("button", { name: "Add to graph" }));
    expect(label()).toContain("m = 2.00 ± 0.10");
    expect(label()).toContain("R² = ");
    expect(label()).toContain("y = ");
  });

  it("table on: only the equation and R² remain; removing the table brings the parameters back", () => {
    render(ui());
    fireEvent.click(screen.getByText("Result on graph"));
    fireEvent.click(screen.getByRole("button", { name: "Add to graph" }));
    fireEvent.click(screen.getByText("Results table on graph"));
    fireEvent.click(screen.getByRole("button", { name: "Add results table to graph" }));
    expect(useApp.getState().layers).toHaveLength(1);
    expect(label()).not.toContain("m = ");
    expect(label()).not.toContain("N = ");
    expect(label()).toContain("R² = ");
    expect(label()).toContain("y = ");
    act(() => useApp.getState().undo()); // the table's own undo step
    expect(useApp.getState().layers).toEqual([]);
    expect(label()).toContain("m = 2.00 ± 0.10");
  });

  it("a label added while the table is already on prints only the equation and R², clear of the table", () => {
    render(ui());
    fireEvent.click(screen.getByText("Results table on graph"));
    fireEvent.click(screen.getByRole("button", { name: "Add results table to graph" }));
    fireEvent.click(screen.getByText("Result on graph"));
    fireEvent.click(screen.getByRole("button", { name: "Add to graph" }));
    expect(label()).not.toContain("m = ");
    expect(label()).toContain("R² = ");
  });
});
