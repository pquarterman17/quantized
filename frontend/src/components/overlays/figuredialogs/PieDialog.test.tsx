// The pie popup: every control reaches `PlotView.pie`, one undo step per session,
// Cancel keeps what Apply wrote, a field out of range blocks OK and says why.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const st = () => useApp.getState();
const LABELS = ["alpha", "beta", "gamma"];
const COLORS = ["#1f77b4", "#ff7f0e", "#2ca02c"];

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ pie: undefined, history: [], future: [] });
});

const open = (slice: number | null = null) => {
  openFigureDialog({ kind: "pie", labels: LABELS, keys: LABELS, colors: COLORS, slice });
  render(<FigureDialogs />);
};
const field = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

describe("Pie popup", () => {
  it("opens on the slice that was double-clicked, with its own colour", () => {
    open(1);
    expect(screen.getByRole("dialog", { name: "Pie chart" })).toBeInTheDocument();
    expect(screen.getByLabelText("Slice")).toHaveValue("1");
    expect(screen.getByLabelText("Slice colour")).toHaveValue("#ff7f0e");
  });

  it("writes the slice and the pie fields, and undo takes them all back in ONE step", () => {
    open(2);
    fireEvent.change(screen.getByLabelText("Slice colour"), { target: { value: "#112233" } });
    field("Pull-out", "15");
    field("Border width", "2");
    field("Start angle", "45");
    fireEvent.change(screen.getByLabelText("Direction"), { target: { value: "ccw" } });
    fireEvent.change(screen.getByLabelText("Labels"), { target: { value: "beside" } });
    fireEvent.click(screen.getByLabelText("Label shows name"));
    field("Value digits", "2");
    field("Smallest labelled slice", "8");
    fireEvent.click(screen.getByRole("checkbox", { name: "Legend" }));
    field("Size", "70");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().pie).toEqual({
      startAngle: 45, clockwise: false, labelPlace: "beside", labelParts: ["name", "percent"], valueDecimals: 2,
      minPercent: 8, legend: false, size: 70, slices: { gamma: { color: "#112233", pull: 15, edgeWidth: 2 } },
    });
    expect(useFigureDialog.getState().open).not.toBeNull(); // Apply keeps the popup open
    const before = st().history.length;
    fireEvent.click(screen.getByRole("button", { name: "OK" })); // nothing new since Apply: no second step
    expect(st().history.length).toBe(before);
    expect(useFigureDialog.getState().open).toBeNull();
    st().undo();
    expect(st().pie).toBeUndefined();
  });

  it("a second Apply in one session is still one undo step", () => {
    open(0);
    field("Start angle", "10");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    field("Start angle", "20");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().pie?.startAngle).toBe(20);
    st().undo();
    expect(st().pie).toBeUndefined();
  });

  it("edits two slices in one session: the first slice's typed fields are kept when the picker moves", () => {
    open(0);
    field("Pull-out", "10");
    fireEvent.change(screen.getByLabelText("Slice"), { target: { value: "1" } });
    field("Pull-out", "30");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(st().pie?.slices).toEqual({ alpha: { pull: 10 }, beta: { pull: 30 } });
  });

  it("Cancel keeps what Apply wrote and drops what came after", () => {
    open(null);
    field("Start angle", "30");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    field("Start angle", "60");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(st().pie?.startAngle).toBe(30);
  });

  it("a value out of range blocks Apply and OK, with the range beside the field", () => {
    open(0);
    field("Pull-out", "80");
    expect(screen.getByLabelText("Pull-out")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/0 to 50/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().pie).toBeUndefined();
    field("Pull-out", "");
    field("Start angle", "361");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("returning every field to its default leaves no saved options", () => {
    useApp.setState({ pie: { startAngle: 45 } });
    open(null);
    field("Start angle", "");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(st().pie).toBeUndefined();
  });

  it("the label parts always keep one ticked", () => {
    open(null);
    fireEvent.click(screen.getByLabelText("Label shows percent"));
    expect(screen.getByLabelText("Label shows percent")).toBeChecked();
  });
});
