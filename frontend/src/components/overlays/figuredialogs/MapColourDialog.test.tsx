// The map's "Colour map" popup, through the real host: palette, reversed, colours beyond the range, the colour bar tab, one
// undo step per Apply, and the fields that cannot apply being disabled WITH their reason.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { DEFAULT_MAP_VIEW, mapViewFor } from "../../../lib/mapView";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const ds: Dataset = { id: "d", name: "map.csv", data: { time: [0, 1], values: [[1, 2, 3], [3, 4, 5]], labels: ["x", "y", "z"], units: ["", "", ""], metadata: {} } };
const st = () => useApp.getState();
const view = () => mapViewFor(st().mapViews, "d");

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ datasets: [ds], activeId: "d", mapViews: {}, originFigures: [], history: [], future: [] });
});

const open = (mapView?: Partial<typeof DEFAULT_MAP_VIEW>) => {
  if (mapView) useApp.setState({ mapViews: { d: { ...DEFAULT_MAP_VIEW, ...mapView } } });
  openFigureDialog({ kind: "colorMap", datasetId: "d" });
  render(<FigureDialogs />);
};

describe("Colour map popup: Colours", () => {
  it("applies a palette, reversed, and colours beyond the range as ONE undo step, and Undo takes them back", () => {
    open();
    expect(screen.getByRole("dialog", { name: "Colour map" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Palette"), { target: { value: "plasma" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Reversed" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Below the range" }));
    fireEvent.change(screen.getByLabelText("Below the range colour"), { target: { value: "#ff00ff" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Missing cells" }));
    const before = st().history.length;
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(view().look).toEqual({ palette: { name: "plasma", reverse: true, under: "#ff00ff", bad: "#808080" } });
    expect(st().history.length).toBe(before + 1);
    expect(screen.getByRole("dialog")).toBeInTheDocument(); // Apply keeps the popup open
    st().undo();
    expect(view().look).toBeUndefined();
  });

  it("picking one of the four built-in palettes sets the colormap and no look", () => {
    open();
    fireEvent.change(screen.getByLabelText("Palette"), { target: { value: "magma" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(view().colormap).toBe("magma");
    expect(view().look).toBeUndefined();
    expect(useFigureDialog.getState().open).toBeNull();
  });

  it("Cancel closes and writes nothing", () => {
    open();
    fireEvent.change(screen.getByLabelText("Palette"), { target: { value: "jet" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(view()).toBe(DEFAULT_MAP_VIEW);
    expect(st().history.length).toBe(0);
  });

  it("warns about jet and rainbow", () => {
    open();
    fireEvent.change(screen.getByLabelText("Palette"), { target: { value: "jet" } });
    expect(screen.getByRole("note")).toHaveTextContent(/false edges/);
  });

  it("the centre needs a diverging palette, and says so", () => {
    open();
    expect(screen.getByLabelText("Centre value")).toBeDisabled();
    expect(screen.getByText(/Centring needs a diverging palette/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Palette"), { target: { value: "coolwarm" } });
    expect(screen.getByLabelText("Centre value")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Centre value"), { target: { value: "2.5" } });
    fireEvent.blur(screen.getByLabelText("Centre value"));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(view().look?.palette).toEqual({ name: "coolwarm", centre: 2.5 });
  });

  it("own colours start from the current ramp, can be edited and pasted as text, and need two", () => {
    open();
    fireEvent.change(screen.getByLabelText("Palette"), { target: { value: "custom" } });
    expect(screen.getByLabelText("Colour stops").querySelectorAll("li")).toHaveLength(5);
    fireEvent.change(screen.getByLabelText("Colours as text"), { target: { value: "0 #000000\n100 #ffffff" } });
    expect(screen.getByLabelText("Colour stops").querySelectorAll("li")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Remove stop 1" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(view().look?.palette?.stops).toEqual([{ at: 0, color: "#000000" }, { at: 1, color: "#ffffff" }]);
  });

  it("an imported page's colour list is shown as the starting choice", () => {
    useApp.setState({
      originFigures: [{ id: "f", datasetId: "d", figure: { map: { kind: "heatmap" }, map_scale: { range: [0, 1], colors: ["#ff0000", "#0000ff"] } } } as never],
    });
    open();
    expect((screen.getByLabelText("Palette") as HTMLSelectElement).value).toBe("page");
    expect(screen.getByRole("option", { name: "Imported page colours (2)" })).toBeInTheDocument();
  });
});

describe("Colour map popup: Colour bar", () => {
  const bar = () => {
    fireEvent.click(screen.getByRole("tab", { name: "Colour bar" }));
  };

  it("hides the bar, moves it, titles it and sets its ticks, all in one Apply", () => {
    open();
    bar();
    fireEvent.change(screen.getByLabelText("Colour bar side"), { target: { value: "bottom" } });
    fireEvent.change(screen.getByLabelText("Colour bar title"), { target: { value: "Counts" } });
    fireEvent.change(screen.getByLabelText("Colour bar tick step"), { target: { value: "2" } });
    fireEvent.blur(screen.getByLabelText("Colour bar tick step"));
    fireEvent.change(screen.getByLabelText("Colour bar number format"), { target: { value: "fixed" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(view().look).toEqual({ bar: { side: "bottom", title: "Counts", step: 2, format: "fixed" } });
    expect(st().history.length).toBe(1);
  });

  it("show false is the only stored form of a hidden bar and the side stops applying", () => {
    open();
    bar();
    fireEvent.click(screen.getByRole("checkbox", { name: "Show colour bar" }));
    expect(screen.getByLabelText("Colour bar side")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(view().look).toEqual({ bar: { show: false } });
  });

  it("a log colour scale disables step and format with the reason", () => {
    open({ logZ: true });
    bar();
    expect(screen.getByLabelText("Colour bar tick step")).toBeDisabled();
    expect(screen.getByLabelText("Colour bar number format")).toBeDisabled();
    expect(screen.getByText(/labels its decades/)).toBeInTheDocument();
  });

  it("the 3-D view has its own bar: the tab says so and its fields are off", () => {
    open({ view3d: { kind: "surface", elev: 30, azim: -60, zLabel: "", zUnit: "", style: "default", title: "", zoom: 1, dropLines: false } });
    bar();
    expect(screen.getByLabelText("Colour bar side")).toBeDisabled();
    expect(screen.getByRole("note")).toHaveTextContent(/3-D view draws its own colour bar/);
  });

  it("the title field shows the page's title as its hint", () => {
    useApp.setState({ originFigures: [{ id: "f", datasetId: "d", figure: { map: { kind: "heatmap" }, map_colorbar_title: "Current (nA)" } } as never] });
    open();
    bar();
    expect(screen.getByLabelText("Colour bar title")).toHaveAttribute("placeholder", "Current (nA)");
  });
});

describe("Colour map popup: Levels and lines", () => {
  const tab = () => fireEvent.click(screen.getByRole("tab", { name: "Levels and lines" }));

  it("an untouched map shows the kind its Contour toggle gives and writes no kind", () => {
    useApp.setState({ contourOn: true, contourLevelCount: 6 });
    open();
    tab();
    expect((screen.getByLabelText("Map kind") as HTMLSelectElement).value).toBe("heatLines");
    expect((screen.getByLabelText("Level count") as HTMLInputElement).value).toBe("6");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(view().look).toBeUndefined();
    useApp.setState({ contourOn: false });
  });

  it("sets the kind, levels, lines and labels in one Apply", () => {
    useApp.setState({ contourOn: false, contourLevelCount: 8 });
    open();
    tab();
    fireEvent.change(screen.getByLabelText("Map kind"), { target: { value: "filledLines" } });
    fireEvent.change(screen.getByLabelText("Levels given as"), { target: { value: "step" } });
    fireEvent.change(screen.getByLabelText("Levels from"), { target: { value: "0" } });
    fireEvent.blur(screen.getByLabelText("Levels from"));
    fireEvent.change(screen.getByLabelText("Levels step"), { target: { value: "2" } });
    fireEvent.blur(screen.getByLabelText("Levels step"));
    fireEvent.change(screen.getByLabelText("Minor levels"), { target: { value: "1" } });
    fireEvent.blur(screen.getByLabelText("Minor levels"));
    fireEvent.change(screen.getByLabelText("Line dash"), { target: { value: "dashdot" } });
    fireEvent.change(screen.getByLabelText("Line colour"), { target: { value: "one" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Label the lines" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(view().look).toEqual({
      kind: "filledLines",
      levels: { mode: "step", from: 0, step: 2, minor: 1 },
      lines: { colour: "#000000", dash: "dashdot", labels: true },
    });
    expect(st().history.length).toBe(1);
  });

  it("a kind that draws no lines disables the line fields with the reason", () => {
    open({ look: { kind: "filled" } });
    tab();
    expect(screen.getByLabelText("Line width (pt)")).toBeDisabled();
    expect(screen.getByLabelText("Line colour")).toBeDisabled();
    expect(screen.getByText("This kind draws no lines.")).toBeInTheDocument();
    expect(screen.getByLabelText("Level count")).toBeEnabled();
  });

  it("a plain heat map draws no contours: levels and lines are off, with the reason", () => {
    open({ look: { kind: "heat" } });
    tab();
    expect(screen.getByLabelText("Level count")).toBeDisabled();
    expect(screen.getByText("This kind draws no contours.")).toBeInTheDocument();
  });

  it("a 3-D view has no contours, and its Colours tab says what it keeps", () => {
    open({ view3d: { kind: "surface", elev: 30, azim: -60, zLabel: "", zUnit: "", style: "default", title: "", zoom: 1, dropLines: false } });
    tab();
    expect(screen.getByLabelText("Map kind")).toBeDisabled();
    expect(screen.getAllByText("A 3-D view has no contours.").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("tab", { name: "Colours" }));
    expect(screen.getByLabelText("Below the range colour")).toBeDisabled();
    expect(screen.getByLabelText("Palette")).toBeEnabled();
  });

  it("a custom dash takes a list of lengths", () => {
    open({ look: { kind: "lines" } });
    tab();
    fireEvent.change(screen.getByLabelText("Line dash"), { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Dash lengths"), { target: { value: "4 2 1 2" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(view().look?.lines).toEqual({ dash: "custom", dashList: [4, 2, 1, 2] });
  });
});
