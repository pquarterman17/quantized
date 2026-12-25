// The "peaks" overlay is drawn as dots with no line, so its legend sample is a dot too (the export's legend: line "none"
// plus a marker, tests/test_export_peak_legend.py).
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { PlotSeriesSpec } from "../../lib/plotdata";
import { withPeakOverlay } from "../../lib/plotOverlayAppend";
import { useApp } from "../../store/useApp";
import PlotLegend from "./PlotLegend";

beforeEach(() => {
  useApp.setState({ hiddenChannels: [], seriesLabels: {}, y2Keys: null, legendPos: "ne", legendXY: null, legendFrameXY: null, legendStatic: false, legendTitle: null, plotTool: "pointer" });
});

describe("the peak markers' legend row", () => {
  it("samples a dot and no line, beside a data row that keeps its line", () => {
    const payload = { data: [[0, 1], [1, 2]], series: [{ label: "I", unit: "" }] as PlotSeriesSpec[], xLabel: "", xUnit: "" };
    const { series } = withPeakOverlay(payload as never, { datasetId: "a", y: [null, 2], binding: { xKey: null, yKey: 0 } }, "a");
    const { container } = render(<PlotLegend series={series} plotted={[0]} />);
    const [data, peaks] = [...container.querySelectorAll(".qzk-legend-sample")];
    expect(data!.getAttribute("data-line")).toBe("true");
    expect(peaks!.getAttribute("data-line")).toBe("false");
    expect(peaks!.getAttribute("data-marker")).toBe("circle");
  });
});
