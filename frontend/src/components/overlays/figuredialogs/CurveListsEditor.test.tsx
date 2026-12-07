// The curve lists through the real popup (wave 53): switch the colours to a list, add and move rows, answer the vary switch for this
// graph, save "my list", Apply -> ONE undo step; a graph with nothing set stays null.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MY_LISTS_KEY } from "../../../lib/myCurveLists";
import { useApp } from "../../../store/useApp";
import { useFigureDialog } from "../../../store/figureDialogs";
import ColorGradientDialog from "./ColorGradientDialog";
import PlotDetailsDialog from "./PlotDetailsDialog";

const ds = { id: "d1", name: "d.csv", data: { time: [0, 1], values: [[1, 2, 3], [3, 4, 5]], labels: ["a", "b", "c"], units: ["", "", ""], metadata: {} } };

beforeEach(() => {
  localStorage.removeItem(MY_LISTS_KEY);
  useApp.setState({ datasets: [ds], activeId: "d1", seriesRamp: null, selectedIds: [], history: [], future: [] });
});

describe("curve lists popup", () => {
  it("builds a colour, dash and symbol list and the vary answer, and applies them as one undo step", () => {
    const onClose = vi.fn();
    render(<ColorGradientDialog onClose={onClose} />);
    fireEvent.click(screen.getByRole("radio", { name: "Colours from a list" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to dashes" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to dashes" }));
    fireEvent.click(screen.getByRole("button", { name: "Move dashes 1 down" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to symbols" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Vary dash and marker" }), { target: { value: "off" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    const r = useApp.getState().seriesRamp!;
    expect(r.map).toBeUndefined();
    expect(r.colors?.length).toBeGreaterThanOrEqual(1);
    expect(r.dashes).toEqual(["dashed", "solid"]);
    expect(r.symbols).toHaveLength(1);
    expect(r.vary).toBe(false);
    expect(onClose).toHaveBeenCalled();
    useApp.getState().undo();
    expect(useApp.getState().seriesRamp).toBeNull();
  });

  it("saves my list and offers it again; Reset lists empties the rows; an untouched Apply on a plain graph writes the gradient as before", () => {
    const { unmount } = render(<ColorGradientDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole("radio", { name: "Colours from a list" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to dashes" }));
    fireEvent.click(screen.getByRole("button", { name: "Save as my list" }));
    expect(JSON.parse(localStorage.getItem(MY_LISTS_KEY)!).dashes).toEqual(["solid"]);
    fireEvent.click(screen.getByRole("button", { name: "Reset lists" }));
    expect(screen.queryByRole("group", { name: "Dashes" })?.querySelectorAll("li")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Use my list" }));
    expect(screen.getByRole("group", { name: "Dashes" }).querySelectorAll("li")).toHaveLength(1);
    unmount();
    render(<ColorGradientDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useApp.getState().seriesRamp).toEqual({ map: "viridis" });
  });

  it("a hand-edited saved list never reaches the dialog", () => {
    localStorage.setItem(MY_LISTS_KEY, JSON.stringify({ colors: ["red"], dashes: ["wavy", "dotted"], symbols: 5 }));
    render(<ColorGradientDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole("radio", { name: "Colours from a list" }));
    fireEvent.click(screen.getByRole("button", { name: "Use my list" }));
    expect(screen.getByRole("group", { name: "Dashes" }).querySelectorAll("li")).toHaveLength(1);
  });

  it("the curve's own popup opens it", () => {
    render(<PlotDetailsDialog channel={0} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Curve lists…" }));
    expect(useFigureDialog.getState().open).toEqual({ kind: "colorGradient" });
  });
});
