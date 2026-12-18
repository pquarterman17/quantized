// The Rows tab names a curve as the legend does: on a graph whose curves share one unit (carried by the Y title) the bare label.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import PlotLegend from "../../Stage/PlotLegend";
import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const graph = (flag: boolean, units: string[]): Dataset => ({
  id: "g", name: "Graph1",
  data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["S1", "S2"], units, metadata: flag ? { legend_unit_on_axis: true } : {} },
});

function open(ds: Dataset) {
  useFigureDialog.setState({ open: null });
  useApp.setState({ datasets: [ds], activeId: "g", yKeys: null, xKey: null, seriesLabels: {}, showLegend: true, legendPos: "auto", legendXY: null, legendFrameXY: null, plotTool: "pointer", history: [], future: [] });
  const { container } = render(<><PlotLegend series={[{ label: "S1", unit: "Ohm" }, { label: "S2", unit: "Ohm" }]} plotted={[0, 1]} hidden={[false, false]} /><FigureDialogs /></>);
  fireEvent.doubleClick(container.querySelector(".qzk-legend") as HTMLElement);
}

describe("Legend Rows tab names", () => {
  beforeEach(() => undefined);
  it("drop the shared unit the legend drops", async () => {
    open(graph(true, ["Ohm", "Ohm"]));
    fireEvent.click(await screen.findByRole("tab", { name: "Rows" }));
    expect(await screen.findByLabelText("Legend entry for S1")).toBeInTheDocument();
  });
  it("keep the unit when the curves do not share one", async () => {
    open(graph(true, ["Ohm", "emu"]));
    fireEvent.click(await screen.findByRole("tab", { name: "Rows" }));
    expect(await screen.findByLabelText("Legend entry for S1 (Ohm)")).toBeInTheDocument();
  });
});
