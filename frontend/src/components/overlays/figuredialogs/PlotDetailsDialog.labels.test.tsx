// Wave 53, the labels of one curve, through the real popup: a double-click on the curve opens Format curves, "Labels" is changed, OK applies
// it as ONE undo step; the layout and the export request carry it, and a plot-wide setting of an older file is the default of the curve.

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { usePlotStageActions } from "../../Stage/usePlotStageActions";
import { pointLabelLayoutFor } from "../../../lib/figurePointLabels";
import { setCurveLabels } from "../../../store/curveLabels";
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
const select = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });


const labels = (ch = 0) => useApp.getState().seriesStyles[ch]?.labels;

describe("Format curves: the Labels tab", () => {
  it("is off by default; choosing what, which rows, format, place, size, colour and angle is one undo step and reaches the layout", async () => {
    await openByDoubleClick(0);
    tab("Labels");
    expect(screen.getByLabelText("Label text")).toHaveValue("off");
    expect(screen.queryByLabelText("Label position")).toBeNull();
    select("Label text", "y");
    select("Which points", "every");
    fireEvent.change(screen.getByLabelText("Every n-th"), { target: { value: "2" } });
    select("Label format", "fixed");
    fireEvent.change(screen.getByLabelText("Label decimals"), { target: { value: "1" } });
    select("Label position", "above");
    fireEvent.change(screen.getByLabelText("Label offset"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Label size"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Label angle"), { target: { value: "45" } });
    expect(labels()).toBeUndefined(); // the draft only
    apply();
    expect(labels()).toEqual({ mode: "every", what: "y", every: 2, fmt: "fixed", digits: 1, position: "above", offset: 6, size: 12, angle: 45 });
    expect(useApp.getState().history).toHaveLength(1);
    const view = useApp.getState();
    const l = pointLabelLayoutFor({ dataset: DS, view, spec: null, groupKey: null, encoding: undefined, selected: null });
    expect(l.points.map((p) => p.text).sort()).toEqual(["1.0", "3.0"]); // the first row and then every 2nd, one decimal
    expect(l.points.every((p) => p.look?.position === "above" && p.look.angle === 45)).toBe(true);
    useApp.getState().undo();
    expect(labels()).toBeUndefined();
  });

  it("a plot-wide setting of an older file is this curve's labels until it gets its own; the first edit writes one, the plot-wide one stays for the others", async () => {
    useApp.setState({ pointLabels: { key: 2, mode: "top", topN: 10 } });
    await openByDoubleClick(0);
    tab("Labels");
    expect(screen.getByLabelText("Label text")).toHaveValue("column");
    expect(screen.getByLabelText("Label column")).toHaveValue("2");
    select("Label position", "right");
    apply();
    expect(labels()).toMatchObject({ mode: "top", key: 2, position: "right" });
    expect(useApp.getState().pointLabels).toEqual({ key: 2, mode: "top", topN: 10 });
  });

  it("the card's first write carries the plot-wide setting onto every shown curve and clears it, in one undo step", () => {
    useApp.setState({ pointLabels: { key: 2, mode: "top", topN: 5 } });
    setCurveLabels(0, { mode: "all", what: "y" }, [0, 1]);
    expect(useApp.getState().pointLabels).toBeNull();
    expect(labels(0)).toEqual({ mode: "all", what: "y" });
    expect(labels(1)).toEqual({ key: 2, mode: "top", topN: 5 });
    useApp.getState().undo();
    expect(useApp.getState().pointLabels).toEqual({ key: 2, mode: "top", topN: 5 });
    expect(labels(0)).toBeUndefined();
    setCurveLabels(0, null, [0, 1]);
    expect(labels(0)).toEqual({ mode: "off" });
  });

  it("Avoid overlaps on this curve disables the position and the angle WITH the reason and writes the leader options", async () => {
    useApp.setState({ seriesStyles: { 0: { labels: { mode: "top", what: "y", position: "above" } } } });
    await openByDoubleClick(0);
    tab("Labels");
    expect(screen.getByLabelText("Label position")).not.toBeDisabled();
    fireEvent.click(screen.getByLabelText("Avoid overlaps"));
    fireEvent.change(screen.getByLabelText("Leader distance"), { target: { value: "3" } });
    expect(screen.getByLabelText("Label position")).toBeDisabled();
    expect(screen.getByLabelText("Label angle")).toBeDisabled();
    expect(screen.getByTitle(/the placement picks the slot and the labels stay level/)).toBeInTheDocument();
    apply();
    expect(labels()?.avoid).toEqual({ leaderDistance: 3, leaderWidth: 0.75, leaderDashed: false });
  });

  it("a curve nobody touched keeps its style and records no undo step", async () => {
    useApp.setState({ seriesStyles: { 0: { labels: { mode: "top", what: "y" } } } });
    await openByDoubleClick(0);
    tab("Labels");
    apply();
    expect(labels()).toEqual({ mode: "top", what: "y" });
    expect(useApp.getState().history).toHaveLength(0);
  });
});
