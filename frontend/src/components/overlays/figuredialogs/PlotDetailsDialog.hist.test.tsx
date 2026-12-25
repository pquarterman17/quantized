// Item 53 (S43): "Draw as histogram" in Format curves > Fill and bars, entered the way the user does (a double-click on the
// curve, a field, OK), then the store, the refusal beside the fields, one undo step, and the screen's own binning of it.

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { iconSelect, pickIcon } from "../../../test/iconSelect";

import { seriesKeys } from "../../../lib/formatParts";
import { portableStyle } from "../../../lib/graphFormat";
import { histCounts, histReasons } from "../../../lib/histSeries";
import type uPlot from "uplot";

import { usePlotStageActions } from "../../Stage/usePlotStageActions";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const DS: Dataset = {
  id: "d1",
  name: "ds",
  data: {
    time: [0, 1, 2, 3],
    values: [[1, 0.1, 5, 7], [2, 0.1, 6, 8], [3, 0.1, 7, 9], [9, 0.1, 7, 9]],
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
const select = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });


describe("Format curves: Draw as histogram", () => {
  it("starts from the column's own range, edits width, begin, end, height and sides, and is one undo step", async () => {
    useApp.setState({ yKeys: [0] }); // one curve plotted
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.queryByLabelText("histogram series bin width")).toBeNull(); // off until asked
    fireEvent.click(screen.getByRole("checkbox", { name: "Draw as histogram" }));
    const width = screen.getByRole("textbox", { name: "histogram series bin width" });
    expect(screen.getByRole("textbox", { name: "histogram series begin" })).toHaveValue("1");
    expect(screen.getByRole("textbox", { name: "histogram series end" })).toHaveValue("9");
    fireEvent.change(width, { target: { value: "2" } });
    fireEvent.blur(width);
    select("histogram series height", "density");
    select("histogram series closed side", "right");
    select("histogram series last bin", "clip");
    expect(styles()[0]).toBeUndefined(); // draft only
    apply();
    const hist = styles()[0]?.hist;
    expect(hist).toMatchObject({ begin: 1, end: 9, width: 2, closed: "right", lastBin: "clip", norm: "density" });
    // the screen bins it the way the server's export does: every value in a bin, density area 1
    const got = histCounts([1, 2, 3, 9], hist!);
    if (typeof got === "string") throw new Error(got);
    expect(got.edges).toEqual([1, 3, 5, 7, 9]);
    expect(got.heights.reduce((a, h, k) => a + h * (got.edges[k + 1] - got.edges[k]), 0)).toBeCloseTo(1, 12);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(styles()[0]?.hist).toBeUndefined();
  });

  it("refuses a width of more than 2000 bins and an end below the begin beside the field, and says when a value is outside", async () => {
    useApp.setState({ yKeys: [0] }); // one curve plotted
    await openByDoubleClick(0);
    tab("Fill and bars");
    fireEvent.click(screen.getByRole("checkbox", { name: "Draw as histogram" }));
    const width = screen.getByRole("textbox", { name: "histogram series bin width" });
    fireEvent.change(width, { target: { value: "0.001" } });
    fireEvent.blur(width);
    expect(await screen.findByRole("alert")).toHaveTextContent(/makes 8000 bins; at most 2000/);
    const end = screen.getByRole("textbox", { name: "histogram series end" });
    fireEvent.change(end, { target: { value: "0" } });
    fireEvent.blur(end);
    expect(await screen.findAllByRole("alert")).not.toHaveLength(0);
    fireEvent.change(end, { target: { value: "5" } }); // 9 is above the last edge: the series is refused, and the popup says so
    fireEvent.blur(end);
    expect(await screen.findByText(/1 value outside the bins \(1 to 5\): not drawn/)).toBeInTheDocument();
  });

  it("with two curves plotted, ticking it turns both into histograms on one shared range, and one Undo brings both lines back", async () => {
    useApp.setState({ yKeys: [0, 2] });
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.getByRole("checkbox", { name: "Draw all plotted curves as histograms" })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Draw as histogram" }));
    const width = screen.getByRole("textbox", { name: "histogram series bin width" });
    fireEvent.change(width, { target: { value: "2" } }); // a typed width is shared
    fireEvent.blur(width);
    apply();
    const [a, b] = [styles()[0]?.hist, styles()[2]?.hist];
    expect(a).toBeDefined();
    expect(b).toMatchObject({ begin: a!.begin, end: a!.end, width: 2, lastBin: a!.lastBin });
    expect(a).toMatchObject({ width: 2, begin: 1, end: 9 }); // pooled over both columns (1..9 and 5..9)
    // the plot draws both: no refusal for either (every value inside the shared bins, one shape)
    const col = (k: number) => DS.data.values.map((r) => r[k]);
    expect(histReasons([col(0), col(2)], [a, b])).toEqual([null, null]);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(styles()[0]?.hist).toBeUndefined();
    expect(styles()[2]?.hist).toBeUndefined();
  });

  it("unticked, refuses to make one curve a histogram beside a line, with the reason, and applies nothing", async () => {
    useApp.setState({ yKeys: [0, 2] });
    await openByDoubleClick(0);
    tab("Fill and bars");
    fireEvent.click(screen.getByRole("checkbox", { name: "Draw all plotted curves as histograms" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Draw as histogram" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/shares a graph only with other histograms/);
    expect(screen.queryByRole("textbox", { name: "histogram series bin width" })).toBeNull();
    apply();
    expect(styles()[0]?.hist).toBeUndefined();
  });

  it("styles a histogram: fill, pattern and border are enabled, the bar width says why it is not", async () => {
    useApp.setState({ yKeys: [0] });
    await openByDoubleClick(0);
    tab("Fill and bars");
    expect(screen.getByText(/Turn on Bars or a Fill above/)).toBeInTheDocument(); // a plain line: nothing to fill yet
    fireEvent.click(screen.getByRole("checkbox", { name: "Draw as histogram" }));
    expect(screen.queryByText(/Turn on Bars or a Fill above/)).toBeNull();
    expect(iconSelect("Fill pattern")).toBeEnabled();
    expect(screen.getByLabelText("Border width")).toBeEnabled();
    expect(screen.getByLabelText("Fill colour")).toBeEnabled();
    expect(screen.getByLabelText("Bar width")).toBeDisabled();
    expect(screen.getByLabelText("Bar width").closest("div")).toHaveAttribute("title", expect.stringMatching(/as wide as their bins/));
    pickIcon("Fill pattern", "forward");
    fireEvent.change(screen.getByLabelText("Border width"), { target: { value: "2" } });
    apply();
    expect(styles()[0]).toMatchObject({ fillPattern: "forward", edgeWidth: 2 });
    expect(styles()[0]?.hist).toBeDefined();
  });

  it("is a curve option: copy and paste format and templates carry it as they carry `bars`", () => {
    const hist = { begin: 0, end: 4, width: 1, closed: "left" as const, lastBin: "full" as const, norm: "count" as const };
    expect(seriesKeys(new Set(["curveOptions"]))).toContain("hist");
    expect(portableStyle({ hist, bars: true })).toMatchObject({ hist, bars: true });
  });

  it("a series that never had a histogram saves no hist key", async () => {
    await openByDoubleClick(0);
    tab("Fill and bars");
    apply();
    expect(styles()[0]?.hist).toBeUndefined();
  });
});
