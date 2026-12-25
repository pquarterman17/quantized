// "Row number" as a plot's X (audit row C63), through the real Channels card, the real Plot setup and the real store: the sheet gets a
// computed column `row()` named "Row number", the plot's X is that column, and every reader of an X reads it.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import ChannelsCard from "../components/Inspector/ChannelsCard";
import PlotSetupDialog from "../components/overlays/figuredialogs/PlotSetupDialog";
import { maskCurveRows } from "../lib/figureCurveRows";
import { buildFigureSpecFromDocument } from "../lib/figureSpec";
import { createFigureDocument } from "../lib/figureDocument";
import { defaultPlotView } from "../lib/plotview";
import { rowNumberChannel } from "../lib/rowNumberColumn";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";

const N = 6;
const ds = (): Dataset => ({
  id: "d1", name: "r.dat",
  data: { time: [10, 20, 30, 40, 50, 60], values: Array.from({ length: N }, (_v, i) => [100 + i, 200 + i]), labels: ["Signal", "Other"], units: ["", ""], metadata: { x_column_name: "T" } },
});
const app = () => useApp.getState();
const live = () => app().datasets.find((d) => d.id === "d1")!;

beforeEach(() => {
  useApp.setState({ ...defaultPlotView(), datasets: [ds()], activeId: "d1", history: [], future: [], plotWindows: [], focusedWindowId: null, seriesStyles: {} });
});

describe("the Channels card X list", () => {
  it("offers Row number; choosing it adds the column, makes it the X, in one undo step", async () => {
    render(<ChannelsCard active={live()} />);
    fireEvent.click(screen.getByText("Channels")); // the card starts closed
    fireEvent.change(screen.getByTitle(/Channel to use as the graph's x-axis/), { target: { value: "rows" } });
    await waitFor(() => expect(app().xKey).toBe(2));
    expect(rowNumberChannel(live())).toBe(2);
    expect(live().data.labels).toEqual(["Signal", "Other", "Row number"]);
    expect(live().data.values.map((r) => r[2])).toEqual([1, 2, 3, 4, 5, 6]); // 1-based, as the row header
    expect(app().history).toHaveLength(1);
    app().undo();
    expect(app().xKey).toBeNull();
    expect(live().data.labels).toEqual(["Signal", "Other"]);
  });

  it("a sheet that has the column lists it as a normal channel, and the virtual entry is gone", async () => {
    app().addFormula("d1", "Row number", "row()");
    render(<ChannelsCard active={live()} />);
    fireEvent.click(screen.getByText("Channels"));
    const options = Array.from((screen.getByTitle(/Channel to use as the graph's x-axis/) as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options.filter((t) => t === "Row number")).toHaveLength(1);
  });
});

describe("Plot setup", () => {
  it("lists a virtual Row number row; Apply with it as X adds the column and plots against it (one undo step)", async () => {
    render(<PlotSetupDialog onClose={() => undefined} />);
    fireEvent.click(screen.getByLabelText("Row number (adds a column): X"));
    fireEvent.click(screen.getByLabelText("Signal: Y"));
    fireEvent.click(screen.getByLabelText("Other: not used"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(app().xKey).toBe(2));
    expect(live().data.labels).toEqual(["Signal", "Other", "Row number"]);
    expect(app().yKeys).toEqual([0]);
    expect(app().history).toHaveLength(1);
  });
});

describe("what reads the row number as X", () => {
  const withX = () => { app().addFormula("d1", "Row number", "row()"); app().setXKey(2); app().setYKeys([0]); };

  it("the export names the axis from the column and carries the numbers", () => {
    withX();
    const view = { ...defaultPlotView(), xKey: 2, yKeys: [0] };
    const spec = buildFigureSpecFromDocument(createFigureDocument({ id: "w1", name: "A", datasetId: "d1", view }), live(), "rn", { fmt: "svg" });
    expect(spec.x_key).toBe(2);
    expect(spec.dataset.labels[2]).toBe("Row number");
    expect(spec.dataset.values.map((r) => r[2])).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("a curve with its own rows keeps the TRUE row number, not 1..n", () => {
    withX();
    const view = { ...defaultPlotView(), xKey: 2, yKeys: [0], seriesStyles: { 0: { rows: { from: 3, to: 4 } } } };
    const masked = maskCurveRows(view, live().data);
    expect(masked.values.map((r) => r[2])).toEqual([1, 2, 3, 4, 5, 6]); // the X column is whole
    expect(masked.values.map((r) => (Number.isNaN(r[0]) ? "x" : r[0]))).toEqual(["x", "x", "x", 103, 104, "x"]); // rows 4-5 of the sheet (0-based 3 to 4)
  });

  it("a log X axis and rows inserted or deleted at the top renumber with the sheet", () => {
    withX();
    app().setXScale("log");
    expect(Math.min(...live().data.values.map((r) => r[2]))).toBe(1); // row 1 is a valid point on a log axis
    app().insertRows("d1", 0, 2);
    expect(live().data.values.map((r) => r[2])).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    app().deleteRows("d1", [0]);
    expect(live().data.values.map((r) => r[2])).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("is saved with the sheet's own formulas and reopens as the same X", () => {
    withX();
    const again = structuredClone(live());
    expect(rowNumberChannel(again)).toBe(2);
    expect(again.formulas?.[0]?.expr).toBe("row()"); // a formula v0.46.0 evaluates too: nothing to gate
  });
});
