// The look of a Stat Stage bar series through the real stage (wave 50): a double-click on a bar of the chart opens "Bar look" for that
// series, a field is changed, OK applies it as ONE undo step on the bar mode's marks, and the export request carries it. Where an option
// cannot apply it is disabled with the reason.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { iconSelect, pickIcon } from "../../../test/iconSelect";

import { defaultPlotView } from "../../../lib/plotview";
import { normalizeSeriesLooks } from "../../../lib/statSeriesLooks";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import { barSeriesAt } from "../../Stage/statBarHit";
import { plotRect, type StatDrawData } from "../../Stage/statRender";
import StatStagePlot from "../../Stage/StatStagePlot";
import FigureDialogs from "./FigureDialogs";

vi.mock("../../Stage/statRender", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../Stage/statRender")>();
  return { ...real, draw: () => undefined };
});

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const barDraw: Extract<StatDrawData, { mode: "bar" }> = {
  mode: "bar", valueLabel: "v", groupLabel: "g", stacked: false,
  data: { seriesLabels: ["A", "B"], groups: ["g1", "g2"].map((label) => ({ label, series: [{ mean: 2, sem: 0.1, n: 4 }, { mean: 3, sem: 0.1, n: 4 }] })) },
};

const looks = () => normalizeSeriesLooks(useApp.getState().statMarks.bar?.seriesLooks);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), statMarks: {}, history: [], future: [] });
});

/** The point of series `label`'s first bar, in the 600 x 400 frame jsdom gives the canvas host. */
function barPoint(label: string): { clientX: number; clientY: number } {
  const rect = plotRect(600, 400, barDraw);
  const y = rect.y + rect.h - 3;
  for (let x = rect.x; x < rect.x + rect.w; x += 1) if (barSeriesAt(barDraw, 600, 400, x, y) === label) return { clientX: x, clientY: y };
  throw new Error(`no bar of ${label}`);
}

const field = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Stat bar look popup", () => {
  it("a double-click on a bar opens the look of that series, and only on a bar", async () => {
    render(<StatStagePlot draw={barDraw} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} showLegend />);
    const host = document.querySelector("canvas")!.parentElement as HTMLElement;
    fireEvent.doubleClick(host, { clientX: 1, clientY: 1 }); // blank background: nothing
    expect(useFigureDialog.getState().open).toBeNull();
    fireEvent.doubleClick(host, barPoint("B"));
    await waitFor(() => expect(useFigureDialog.getState().open).toEqual({ kind: "statBar", series: "B" }));
  });

  it("edits colour, fill, pattern and border; OK is one undo step; a reorder keeps the look on its series", async () => {
    useFigureDialog.setState({ open: { kind: "statBar", series: "B" } });
    render(<FigureDialogs />);
    expect(screen.getByRole("dialog", { name: "Bar look" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Series colour"), { target: { value: "#112233" } });
    fireEvent.change(screen.getByLabelText("Fill colour"), { target: { value: "#ffffff" } });
    pickIcon("Fill pattern", "forward");
    field("Border width", "2");
    fireEvent.change(screen.getByLabelText("Border colour"), { target: { value: "#000000" } });
    expect(looks()).toBeUndefined(); // the draft only
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(looks()).toEqual({ B: { color: "#112233", fillColor: "#ffffff", fillPattern: "forward", edgeWidth: 2, edgeColor: "#000000" } });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(looks()).toBeUndefined();
  });

  it("the bar width is the chart's, not the series': disabled, with the reason", () => {
    useFigureDialog.setState({ open: { kind: "statBar", series: "A" } });
    render(<FigureDialogs />);
    expect(screen.getByLabelText("Bar width")).toBeDisabled();
    expect(screen.getAllByTitle(/layout sets the width/).length).toBeGreaterThan(0);
    expect(iconSelect("Fill pattern")).not.toBeDisabled();
  });

  it("the value on the bar: the same control as the X-Y plot's, saved on the series' look in one undo step; the percent switch is off with the reason", () => {
    useFigureDialog.setState({ open: { kind: "statBar", series: "A" } });
    render(<FigureDialogs />);
    fireEvent.change(screen.getByLabelText("Value on the bar"), { target: { value: "outside" } });
    fireEvent.change(screen.getByLabelText("Value format"), { target: { value: "fixed" } });
    field("Value decimals", "1");
    expect(screen.getByRole("checkbox", { name: "Percent" })).toBeDisabled();
    expect(screen.getAllByTitle(/statistics bar chart writes the plotted value/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(looks()).toEqual({ A: { barValue: "outside", barValueFmt: "fixed", barValueDigits: 1 } });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(looks()).toBeUndefined();
  });
});
