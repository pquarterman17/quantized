// Plan item 50 / OG23 (contract E7, E9): Format curves is the WHOLE curve
// editor. Every test enters the way the user does: a double-click on a curve
// on the Stage (`usePlotStageActions` -> `plotDoubleClick` -> the dialog host),
// changes a field in a tab, and presses Apply; then asserts the store. The
// assertions of the Series style card's tests are re-homed here (the card's
// own tests stay, lane D hides the card behind the switch).

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type uPlot from "uplot";
import { iconSelect, pickIcon } from "../../../test/iconSelect";

import { usePlotStageActions } from "../../Stage/usePlotStageActions";
import { dashPattern } from "../../../lib/dashList";
import { buildExportStyles } from "../../../lib/exportStyles";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const DS: Dataset = {
  id: "d1",
  name: "ds",
  data: {
    time: [0, 1, 2],
    values: [[1, 0.1, 5, 7], [2, 0.1, 6, 8], [3, 0.1, 7, 9]],
    labels: ["Y", "Y err", "Other", "Third"],
    units: ["", "", "", ""],
    metadata: { error_channels: { 0: 1 } },
  },
};

function fakePlot(over: HTMLElement): uPlot {
  return {
    over,
    data: [[0, 100, 200, 300], [10, 20, 150, 40], [10, 20, 300, 40]],
    series: [{}, { scale: "y" }, { scale: "y" }],
    scales: { x: {}, y: {} },
    posToVal: (px: number) => px,
    valToPos: (v: number) => v,
  } as unknown as uPlot;
}

let over: HTMLDivElement;
beforeEach(() => {
  over = document.createElement("div");
  over.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 400 }) as DOMRect;
  document.body.appendChild(over);
  useFigureDialog.setState({ open: null });
  useApp.setState({
    ...defaultPlotView(), datasets: [DS], activeId: "d1", errKeys: {}, seriesStyles: {}, history: [], future: [],
    plotWindows: [], focusedWindowId: null, autoSeriesStyles: false,
  });
});
afterEach(() => over.remove());

/** Double-click the curve for `channel` on the Stage and mount the dialog host. */
async function openByDoubleClick(channel: number) {
  renderHook(() => usePlotStageActions({ current: fakePlot(over) }, null, null, undefined, [channel, 9]));
  over.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: 300, clientY: 250 }));
  await waitFor(() => expect(useFigureDialog.getState().open).toEqual({ kind: "plotDetails", channel }));
  render(<FigureDialogs />);
  return screen.getByRole("dialog", { name: "Format curves" });
}
const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const apply = () => fireEvent.click(screen.getByRole("button", { name: "OK" })); // OK = apply and close
const styles = () => useApp.getState().seriesStyles;
const dlg = () => screen.getByRole("dialog", { name: "Format curves" });
const select = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Format curves: the Line tab", () => {
  it("edits trace, colour, width, dash, gap and double line; Apply is one undo step", async () => {
    await openByDoubleClick(0);
    expect(screen.getByText("Curve: Y")).toBeInTheDocument();
    fireEvent.click(within(dlg()).getByRole("radio", { name: "Both" }));
    fireEvent.click(screen.getByRole("button", { name: "Black" }));
    fireEvent.change(screen.getByLabelText("Line width"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("radio", { name: "Dashed" }));
    fireEvent.change(screen.getByLabelText("Gap between line and symbol"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Double line separation"), { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("radio", { name: "Line in front of the symbols" }));
    expect(styles()[0]).toBeUndefined(); // nothing before Apply
    apply();
    expect(styles()[0]).toMatchObject({
      marker: true, color: "#000000", width: 3, line: "dashed", symbolGap: 2, doubleLine: 1.5, lineFront: true,
    });
    expect(useApp.getState().history).toHaveLength(1);
    expect(useFigureDialog.getState().open).toBeNull();
    useApp.getState().undo();
    expect(styles()[0]).toBeUndefined();
  });

  it("Scatter stores width 0 and a marker; a custom colour is stored as hex", async () => {
    await openByDoubleClick(0);
    fireEvent.click(within(dlg()).getByRole("radio", { name: "Scatter" }));
    fireEvent.change(screen.getByLabelText("Custom color"), { target: { value: "#112233" } });
    apply();
    expect(styles()[0]).toMatchObject({ width: 0, marker: true, color: "#112233" });
  });

  it("shows the DRAWN dash under the auto cycle, marked auto; picking it stores it", async () => {
    useApp.setState({ autoSeriesStyles: true, yKeys: null });
    await openByDoubleClick(1);
    expect(screen.getByText("Dashed (auto)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Dashed" }));
    apply();
    expect(styles()[1]?.line).toBe("dashed");
  });
});

describe("Format curves: cancel paths", () => {
  it("Cancel leaves the store and history untouched", async () => {
    await openByDoubleClick(0);
    fireEvent.click(screen.getByRole("button", { name: "Black" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(styles()).toEqual({});
    expect(useApp.getState().history).toHaveLength(0);
    expect(useFigureDialog.getState().open).toBeNull();
  });

  it("Esc leaves the store and history untouched", async () => {
    await openByDoubleClick(0);
    fireEvent.click(screen.getByRole("button", { name: "Black" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useFigureDialog.getState().open).toBeNull();
    expect(styles()).toEqual({});
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("Apply with nothing edited changes nothing", async () => {
    useApp.setState({ seriesStyles: { 0: { width: 2 } } });
    await openByDoubleClick(0);
    apply();
    expect(styles()).toEqual({ 0: { width: 2 } });
    expect(useApp.getState().history).toHaveLength(0);
    expect(useFigureDialog.getState().open).toBeNull();
  });

  it("Reset style clears the curve's style on Apply, in one undo step", async () => {
    useApp.setState({ seriesStyles: { 0: { width: 2, color: "#ff0000" }, 1: { width: 4 } } });
    await openByDoubleClick(0);
    fireEvent.click(screen.getByRole("button", { name: "Reset style" }));
    expect(styles()[0]).toEqual({ width: 2, color: "#ff0000" }); // draft only
    apply();
    expect(styles()).toEqual({ 1: { width: 4 } });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(styles()[0]).toEqual({ width: 2, color: "#ff0000" });
  });
});

describe("Format curves: the Symbol tab", () => {
  it("edits symbols, fill, edge, opacity, every-N and the text symbol", async () => {
    await openByDoubleClick(0);
    tab("Symbol");
    expect(iconSelect("Symbol shape")).toBeDisabled();
    fireEvent.click(screen.getByText("Show symbols"));
    pickIcon("Symbol shape", "square");
    fireEvent.change(screen.getByLabelText("Symbol size"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("radio", { name: "Open symbol" }));
    fireEvent.change(screen.getByLabelText("Symbol edge color"), { target: { value: "#ff0000" } });
    fireEvent.change(screen.getByLabelText("Symbol fill opacity"), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText("Symbol every N points"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Text symbol"), { target: { value: "x" } });
    select("Text symbol source", "rows");
    apply();
    expect(styles()[0]).toMatchObject({
      marker: true, markerShape: "square", markerSize: 8, markerFill: "hollow", markerEdge: "#ff0000",
      markerAlpha: 0.5, markerEvery: 3, markerText: "x", markerTextFrom: "rows",
    });
    expect(useApp.getState().history).toHaveLength(1);
  });

  it("picks one of Origin's other shapes from the pictures: the kind and the older glyph are stored, any older shape clears it", async () => {
    await openByDoubleClick(0);
    tab("Symbol");
    fireEvent.click(screen.getByText("Show symbols"));
    pickIcon("Symbol shape", "hexagon");
    expect(iconSelect("Symbol shape")).toHaveAttribute("data-value", "hexagon");
    fireEvent.click(iconSelect("Symbol shape"));
    expect(screen.getByRole("option", { name: "Hexagon" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(iconSelect("Symbol shape"), { key: "Escape" });
    apply();
    expect(styles()[0]).toMatchObject({ marker: true, markerKind: "hexagon", markerShape: "circle" });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ marker_kind: "hexagon", marker_shape: "circle" });
    useApp.getState().undo();
    expect(styles()[0]).toBeUndefined();
    cleanup();
    useApp.setState({ seriesStyles: { 0: { marker: true, markerKind: "fivestar", markerShape: "star" } } });
    await openByDoubleClick(0);
    tab("Symbol");
    pickIcon("Symbol shape", "square");
    apply();
    expect(styles()[0]?.markerShape).toBe("square");
    expect(styles()[0]?.markerKind).toBeUndefined();
    expect(buildExportStyles([0], styles())[0]).not.toHaveProperty("marker_kind");
  });

  it("sets the symbol edge width in points: stored, sent to the export, one undo step, and emptied back to auto", async () => {
    await openByDoubleClick(0);
    tab("Symbol");
    expect(screen.getByLabelText("Symbol edge width")).toBeDisabled();
    fireEvent.click(screen.getByText("Show symbols"));
    fireEvent.change(screen.getByLabelText("Symbol edge width"), { target: { value: "2.5" } });
    fireEvent.change(screen.getByLabelText("Symbol edge width"), { target: { value: "99" } }); // refused: keeps 2.5
    apply();
    expect(styles()[0]).toMatchObject({ marker: true, markerEdgeWidth: 2.5 });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ marker_edge_width: 2.5 });
    expect(useApp.getState().history).toHaveLength(1);
    cleanup();
    await openByDoubleClick(0);
    tab("Symbol");
    fireEvent.change(screen.getByLabelText("Symbol edge width"), { target: { value: "" } });
    apply();
    expect(styles()[0]?.markerEdgeWidth).toBeUndefined();
  });

  it("styles a text symbol: font, bold and colour are stored, sent to the export, and the series colour returns when unset", async () => {
    useApp.setState({ seriesStyles: { 0: { marker: true, markerText: "A" } } });
    await openByDoubleClick(0);
    tab("Symbol");
    select("Text symbol font", "serif");
    fireEvent.click(screen.getByRole("checkbox", { name: "Bold" }));
    fireEvent.change(screen.getByLabelText("Symbol text color"), { target: { value: "#aa3311" } });
    apply();
    expect(styles()[0]).toMatchObject({ markerText: "A", markerTextFont: "serif", markerTextBold: true, markerTextColor: "#aa3311" });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ marker_text_font: "serif", marker_text_bold: true, marker_text_color: "#aa3311" });
    cleanup();
    await openByDoubleClick(0);
    tab("Symbol");
    select("Text symbol font", "sans-serif");
    fireEvent.click(screen.getByRole("button", { name: "Symbol text: series color" }));
    apply();
    expect(styles()[0]?.markerTextFont).toBeUndefined();
    expect(styles()[0]?.markerTextColor).toBeUndefined();
  });

  it("sets an inside and a jitter: stored, sent to the export, one undo step; an open shape has no inside and says why", async () => {
    await openByDoubleClick(0);
    tab("Symbol");
    expect(screen.getByLabelText("Symbol inside")).toBeDisabled();
    fireEvent.click(screen.getByText("Show symbols"));
    pickIcon("Symbol shape", "square");
    select("Symbol inside", "halfleft");
    fireEvent.change(screen.getByLabelText("Symbol jitter X"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Symbol jitter Y"), { target: { value: "40" } }); // refused: over 25 %
    apply();
    expect(styles()[0]).toMatchObject({ marker: true, markerShape: "square", markerInterior: "halfleft", jitterX: 0.05 });
    expect(styles()[0]?.jitterY).toBeUndefined();
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ marker_interior: "halfleft", jitter_x: 0.05 });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(styles()[0]).toBeUndefined();
    cleanup();
    useApp.setState({ seriesStyles: { 0: { marker: true, markerShape: "plus", markerInterior: "dot" } } });
    await openByDoubleClick(0);
    tab("Symbol");
    expect(screen.getByLabelText("Symbol inside")).toBeDisabled();
    expect(screen.getByLabelText("Symbol inside")).toHaveAttribute("title", "Only a closed shape has an inside");
    pickIcon("Symbol shape", "hexagon");
    expect(screen.getByLabelText("Symbol inside")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Symbol jitter X"), { target: { value: "" } });
    select("Symbol inside", "");
    apply();
    expect(styles()[0]?.markerInterior).toBeUndefined();
  });

  it("shows the cycled glyph marked auto, and picking it stores it", async () => {
    useApp.setState({ autoSeriesStyles: true, seriesStyles: { 1: { marker: true } } });
    await openByDoubleClick(1);
    tab("Symbol");
    expect(iconSelect("Symbol shape")).toHaveTextContent(/Square \(auto\)/);
    pickIcon("Symbol shape", "square");
    apply();
    expect(styles()[1]?.markerShape).toBe("square");
  });
});

describe("Format curves: the Error bars tab", () => {
  it("is on when the Y error is bound only through error roles, and unticking clears both homes", async () => {
    useApp.getState().setErrorRoles("d1", [{ channel: 1, target: 0, axis: "y", side: "both" }]);
    useApp.setState({ history: [] });
    await openByDoubleClick(0);
    tab("Error bars");
    const box = screen.getByRole("checkbox", { name: "Show error bars" });
    expect(box).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Box/ })).toBeInTheDocument();
    fireEvent.click(box);
    expect(useApp.getState().datasets[0].errorRoles).toHaveLength(1); // not before Apply
    apply();
    expect(useApp.getState().datasets[0].errorRoles).toEqual([]);
    expect(useApp.getState().errKeys).toEqual({});
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().datasets[0].errorRoles).toHaveLength(1);
  });

  it("ticking binds the dataset's default error column and one undo step covers it with the look", async () => {
    await openByDoubleClick(0);
    tab("Error bars");
    fireEvent.click(screen.getByRole("checkbox", { name: "Show error bars" }));
    fireEvent.click(screen.getByRole("radio", { name: /shaded band/ }));
    fireEvent.change(screen.getByLabelText("Error bar cap size"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Error bar line width"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Error bar color"), { target: { value: "#00ff00" } });
    apply();
    expect(useApp.getState().errKeys).toEqual({ 0: 1 });
    expect(styles()[0]).toMatchObject({ errorBar: { band: true, cap: 4, width: 2, color: "#00ff00" } });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().errKeys).toEqual({});
    expect(styles()[0]).toBeUndefined();
  });

  it("is disabled when no error column exists for the curve, but a column can still be picked (acceptance 10 U1)", async () => {
    await openByDoubleClick(2);
    tab("Error bars");
    expect(screen.getByRole("checkbox", { name: "Show error bars" })).toBeDisabled();
    const picker = screen.getByRole("combobox", { name: "Error column" }) as HTMLSelectElement;
    expect([...picker.options].map((o) => o.textContent)).toEqual(["± none", "± Y", "± Y err", "± Third"]); // not the curve itself
    fireEvent.change(picker, { target: { value: "3" } });
    expect(useApp.getState().errKeys).toEqual({}); // a draft until Apply
    expect(screen.getByRole("checkbox", { name: "Show error bars" })).toBeChecked();
    apply();
    expect(useApp.getState().errKeys).toEqual({ 2: 3 });
    expect(useApp.getState().datasets[0].errorRoles).toEqual([expect.objectContaining({ channel: 3, target: 2 })]);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().errKeys).toEqual({});
  });

  it("the picker shows the bound column, switches it, and none clears it", async () => {
    await openByDoubleClick(0);
    tab("Error bars");
    const picker = () => screen.getByRole("combobox", { name: "Error column" }) as HTMLSelectElement;
    expect(picker().value).toBe(""); // nothing bound yet
    fireEvent.change(picker(), { target: { value: "1" } });
    apply();
    expect(useApp.getState().errKeys).toEqual({ 0: 1 });
    act(() => useFigureDialog.setState({ open: { kind: "plotDetails", channel: 0 } })); // reopen on the mounted host
    tab("Error bars");
    expect(picker().value).toBe("1");
    fireEvent.change(picker(), { target: { value: "" } });
    apply();
    expect(useApp.getState().errKeys).toEqual({});
  });
});

describe("Format curves: the Fill and bars tab", () => {
  it("edits fill, colour-by, row states and bars", async () => {
    await openByDoubleClick(0);
    tab("Fill and bars");
    select("Fill", "under");
    fireEvent.click(screen.getByText("Color by"));
    fireEvent.change(screen.getByTitle("Colormap"), { target: { value: "magma" } });
    fireEvent.click(screen.getByText("Use row states"));
    apply();
    expect(styles()[0]).toMatchObject({ fill: "under", colorBy: 1, colormap: "magma", rowStates: true });
  });

  it("bars clear the markers and fill, as the card does", async () => {
    useApp.setState({ seriesStyles: { 0: { marker: true, fill: "under" } } });
    await openByDoubleClick(0);
    tab("Fill and bars");
    select("Bars", "horizontal");
    apply();
    expect(styles()[0]).toMatchObject({ bars: "horizontal", marker: false });
    expect(styles()[0]?.fill).toBeUndefined();
  });

  it("a floating bar writes the series above too, still one undo step", async () => {
    useApp.setState({ seriesStyles: { 0: { marker: true }, 1: { bars: true } }, yKeys: [0, 1], autoSeriesStyles: true });
    await openByDoubleClick(1);
    tab("Fill and bars");
    fireEvent.click(screen.getByRole("checkbox", { name: /Floats from the series above/ }));
    expect(styles()[0]).toEqual({ marker: true }); // draft only
    apply();
    expect(styles()[1]).toMatchObject({ float: "high" });
    expect(styles()[0]).toMatchObject({ float: "low", bars: true, marker: false });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(styles()[0]).toEqual({ marker: true });
    expect(styles()[1]).toEqual({ bars: true });
  });
});

describe("Format curves: the Line tab's transparency and connect (plan item 55)", () => {
  it("transparency and a monotone connect are one undo step and reach the export request", async () => {
    await openByDoubleClick(0);
    fireEvent.change(screen.getByLabelText("Line transparency"), { target: { value: "30" } });
    select("Line connect", "monotone");
    expect(styles()[0]).toBeUndefined(); // draft only
    apply();
    expect(styles()[0]).toMatchObject({ lineAlpha: 0.7, connect: "monotone" });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ line_alpha: 0.7, connect: "monotone" });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(styles()[0]).toBeUndefined();
  });

  it("clearing the field makes the line opaque again, and a bar series says why it has no transparency", async () => {
    useApp.setState({ seriesStyles: { 0: { lineAlpha: 0.4 } } });
    await openByDoubleClick(0);
    expect(screen.getByLabelText("Line transparency")).toHaveValue("60");
    fireEvent.change(screen.getByLabelText("Line transparency"), { target: { value: "" } });
    apply();
    expect(styles()[0]?.lineAlpha).toBeUndefined();
  });

  it("a bar series cannot fade a line it does not have", async () => {
    useApp.setState({ seriesStyles: { 0: { bars: true } } });
    await openByDoubleClick(0);
    expect(screen.getByLabelText("Line transparency")).toBeDisabled();
    expect(screen.getByText(/Bars have no line to fade/)).toBeInTheDocument();
  });
});

describe("Format curves: the dash list (plan item 55)", () => {
  it("picks one of Origin's kinds and a custom list, in one undo step, and the request carries the lengths", async () => {
    await openByDoubleClick(0);
    pickIcon("Dash pattern", "dashdot");
    expect(screen.queryByLabelText("Dash lengths")).toBeNull();
    pickIcon("Dash pattern", "custom");
    expect(screen.getByLabelText("Dash lengths")).toHaveValue("6 3"); // a visible start
    fireEvent.change(screen.getByLabelText("Dash lengths"), { target: { value: "6 2 1 2" } });
    fireEvent.change(screen.getByLabelText("Dash lengths"), { target: { value: "6 x" } }); // refused: keeps the last good list
    expect(screen.getByLabelText("Dash lengths")).toHaveAttribute("aria-invalid", "true");
    apply();
    expect(styles()[0]).toMatchObject({ line: "custom", dash: [6, 2, 1, 2] });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ line: "custom", dash: [6, 2, 1, 2] });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(styles()[0]).toBeUndefined();
  });

  it("an own list comes back when Custom is chosen again", async () => {
    useApp.setState({ seriesStyles: { 0: { line: "custom", dash: [6, 2, 1, 2] } } });
    await openByDoubleClick(0);
    fireEvent.click(screen.getByRole("radio", { name: "Dashed" }));
    pickIcon("Dash pattern", "shortdot");
    pickIcon("Dash pattern", "custom");
    expect(screen.getByLabelText("Dash lengths")).toHaveValue("6 2 1 2");
  });

  it("the quick buttons and the list are one key: Dashed shows in the list", async () => {
    await openByDoubleClick(0);
    fireEvent.click(screen.getByRole("radio", { name: "Dashed" }));
    expect(iconSelect("Dash pattern")).toHaveAttribute("data-value", "dashed");
    pickIcon("Dash pattern", "shortdot");
    expect(screen.getByRole("radio", { name: "Dashed" })).not.toBeChecked();
    apply();
    expect(styles()[0]).toMatchObject({ line: "shortdot" });
    expect(styles()[0]).not.toHaveProperty("dash");
  });
});

describe("Format curves: an imported dash keeps its name and Origin's lengths", () => {
  const imported = { line: "dashed" as const, dash: "origin" as const, width: 2 };

  it("shows Dashed, follows a width change on screen and in the request, and any kind drops the marker", async () => {
    useApp.setState({ seriesStyles: { 0: imported } });
    await openByDoubleClick(0);
    expect(iconSelect("Dash pattern")).toHaveAttribute("data-value", "dashed");
    expect(screen.getByRole("radio", { name: "Dashed" })).toBeChecked();
    expect(screen.getByText("Origin's lengths")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Line width"), { target: { value: "4" } });
    apply();
    const st = styles()[0]!;
    expect(st).toMatchObject({ line: "dashed", dash: "origin", width: 4 });
    expect(dashPattern(st.line, st.dash, st.width)).toEqual([21.7, 19.9]); // the lengths of the 4 pt line, what the stage strokes
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ line: "dashed", dash: "origin", width: 4 }); // the export reads the width too
    cleanup();
    await openByDoubleClick(0);
    fireEvent.click(screen.getByRole("radio", { name: "Dotted" })); // the quick button
    apply();
    expect(styles()[0]).toMatchObject({ line: "dotted", width: 4 });
    expect(styles()[0]?.dash).toBeUndefined();
    expect(dashPattern("dotted", styles()[0]?.dash, 4)).toEqual([2, 4]); // the app's own again
  });

  it("choosing a kind in the Dash list drops the marker, and a list is not offered the marker's text", async () => {
    useApp.setState({ seriesStyles: { 0: imported } });
    await openByDoubleClick(0);
    pickIcon("Dash pattern", "custom");
    expect(screen.getByLabelText("Dash lengths")).toHaveValue("6 3"); // not "origin"
    apply();
    expect(styles()[0]).toMatchObject({ line: "custom", dash: [6, 3] });
    cleanup();
    useApp.setState({ seriesStyles: { 0: imported } });
    await openByDoubleClick(0);
    pickIcon("Dash pattern", "shortdash");
    apply();
    expect(styles()[0]?.line).toBe("shortdash");
    expect(styles()[0]?.dash).toBeUndefined();
  });
});

describe("Format curves: the Marks tab", () => {
  it("edits size-by, drop lines and rug on Marks, and the connect on Line", async () => {
    await openByDoubleClick(0);
    tab("Marks");
    fireEvent.click(screen.getByText("Size by"));
    select("Drop lines", "x");
    select("Rug marks", "y");
    tab("Line");
    select("Line connect", "spline");
    apply();
    expect(styles()[0]).toMatchObject({ sizeBy: 1, dropLines: "x", rug: "y", connect: "spline" });
  });

  it("the stack total shows on a stacked series and reaches the export request", async () => {
    useApp.setState({ seriesStyles: { 1: { stack: true } } });
    await openByDoubleClick(1);
    tab("Marks");
    fireEvent.click(screen.getByRole("checkbox", { name: /Stack total/ }));
    apply();
    expect(styles()[1]).toMatchObject({ stack: true, stackTotal: true });
    expect(buildExportStyles([0, 1], styles())[1]).toMatchObject({ stack: true, stack_total: true });
  });
});

describe("Format curves: keyboard", () => {
  it("focus starts in the first field and the tabs are a tablist moved by the arrow keys", async () => {
    await openByDoubleClick(0);
    expect(document.activeElement).not.toBeNull();
    expect(within(screen.getByRole("tabpanel")).getAllByRole("radio")[0]).toBe(document.activeElement);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Line", "Symbol", "Error bars", "Fill and bars", "Marks", "Labels", "Vectors", "Offset", "Rows"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    tabs[0].focus();
    act(() => { fireEvent.keyDown(tabs[0], { key: "ArrowRight" }); });
    expect(screen.getByRole("tab", { name: "Symbol" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Symbol" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Line" })).toHaveAttribute("tabindex", "-1");
  });
});

describe("Format curves: the double line's kind (plan item 55)", () => {
  it("thick-thin needs a separation, is one undo step and reaches the request", async () => {
    await openByDoubleClick(0);
    expect(screen.queryByRole("radio", { name: "Thick and thin" })).toBeNull(); // no double line yet
    fireEvent.change(screen.getByLabelText("Double line separation"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("radio", { name: "Thick and thin" }));
    apply();
    expect(styles()[0]).toMatchObject({ doubleLine: 4, doubleKind: "thick-thin" });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ double_line: 4, double_kind: "thick-thin" });
    useApp.getState().undo();
    expect(styles()[0]).toBeUndefined();
  });

  it("with a connect the double line is kept but not drawn, and the popup says so", async () => {
    useApp.setState({ seriesStyles: { 0: { doubleLine: 3, connect: "monotone" } } });
    await openByDoubleClick(0);
    expect(screen.getByText(/drawn on a plain line only/)).toBeInTheDocument();
    expect(buildExportStyles([0], useApp.getState().seriesStyles)[0]).not.toHaveProperty("double_line");
  });
});

describe("Format curves: the symbol size of an imported Origin curve", () => {
  // Origin size 10 on a circle: the app draws 12 (lib/originSymbolRatio.ts); the popup shows Origin's 10.
  const imported = { marker: true, markerShape: "circle" as const, markerSize: 12, originPt: { markerSize: 12, symbolSize: 10 } };

  it("shows Origin's number, keeps it across shapes and draws each shape at its own ratio (stage and export)", async () => {
    useApp.setState({ seriesStyles: { 0: imported } });
    await openByDoubleClick(0);
    tab("Symbol");
    expect(screen.getByLabelText("Symbol size")).toHaveValue("10");
    pickIcon("Symbol shape", "square");
    expect(screen.getByLabelText("Symbol size")).toHaveValue("10"); // not 12
    apply();
    expect(styles()[0]).toMatchObject({ markerShape: "square", markerSize: 10, originPt: { markerSize: 10, symbolSize: 10 } });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ marker_shape: "square", marker_size: 10 });
    cleanup();
    await openByDoubleClick(0);
    tab("Symbol");
    pickIcon("Symbol shape", "hexagon"); // 1.3
    fireEvent.change(screen.getByLabelText("Symbol size"), { target: { value: "20" } });
    apply();
    expect(styles()[0]).toMatchObject({ markerSize: 26, originPt: { markerSize: 26, symbolSize: 20 } });
    expect(buildExportStyles([0], styles())[0]).toMatchObject({ marker_size: 26 });
    expect(useApp.getState().history).toHaveLength(2); // one undo step per popup session
  });

  it("a size that is not Origin's any more, a plot not from Origin and a file saved before keep the number as it is", async () => {
    useApp.setState({ seriesStyles: { 0: { ...imported, markerSize: 9 } } }); // edited elsewhere
    await openByDoubleClick(0);
    tab("Symbol");
    expect(screen.getByLabelText("Symbol size")).toHaveValue("9");
    pickIcon("Symbol shape", "square");
    apply();
    expect(styles()[0]?.markerSize).toBe(9);
    cleanup();
    useApp.setState({ seriesStyles: { 0: { marker: true, markerShape: "circle", markerSize: 12, originPt: { markerSize: 12 } } } });
    await openByDoubleClick(0);
    tab("Symbol");
    expect(screen.getByLabelText("Symbol size")).toHaveValue("12");
    pickIcon("Symbol shape", "square");
    apply();
    expect(styles()[0]).toMatchObject({ markerShape: "square", markerSize: 12 });
    cleanup();
    useApp.setState({ seriesStyles: { 0: { ...imported, originPt: { markerSize: 12, symbolSize: -3 } } } }); // unreadable value
    await openByDoubleClick(0);
    tab("Symbol");
    expect(screen.getByLabelText("Symbol size")).toHaveValue("12");
  });
});
