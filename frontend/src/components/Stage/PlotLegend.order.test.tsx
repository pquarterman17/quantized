import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PlotLegend from "./PlotLegend";
import type { PlotSeriesSpec } from "../../lib/plotdata";
import { useApp } from "../../store/useApp";

const series: PlotSeriesSpec[] = [
  { label: "A", unit: "" },
  { label: "B", unit: "" },
];

beforeEach(() => {
  useApp.setState({ hiddenChannels: [], seriesLabels: {}, y2Keys: null, legendPos: "ne", legendTitle: null, plotTool: "pointer", legendLook: undefined });
});

describe("PlotLegend row order (TEA Graph13)", () => {
  it("a look whose order names a row that is not drawn renders and skips that row", async () => {
    // channel 2 sits at position 2 of `plotted`, but only two series are drawn: the order used to ask for series[2]
    useApp.setState({ legendLook: { order: [2, 1] } });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<PlotLegend series={series} plotted={[0, 1, 2]} hidden={[false, false, false]} />);
    await waitFor(() => expect(container.querySelector(".qzk-legend")).not.toBeNull());
    // let the look chunk load and the legend read it
    await waitFor(() => expect(container.querySelectorAll(".it .qzk-legend-label").length).toBe(2));
    expect(container.textContent).toContain("A");
    expect(container.textContent).toContain("B");
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});
