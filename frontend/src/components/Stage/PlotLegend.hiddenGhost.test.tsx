// A masked point's grey "(excluded)" companion follows its curve: the companion of a hidden channel (an error column,
// a hidden curve) has no legend row, while the real curve's companion keeps its row.
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { PlotSeriesSpec } from "../../lib/plotdata";
import { useApp } from "../../store/useApp";
import PlotLegend from "./PlotLegend";

const series: PlotSeriesSpec[] = [
  { label: "R", unit: "" },
  { label: "Err", unit: "" },
  { label: "R (excluded)", unit: "", kind: "points", muted: true },
  { label: "Err (excluded)", unit: "", kind: "points", muted: true },
];

beforeEach(() => {
  useApp.setState({ hiddenChannels: [1], seriesLabels: {}, y2Keys: null, legendPos: "ne", legendXY: null, legendFrameXY: null, legendStatic: false, legendTitle: null, plotTool: "pointer" });
});

describe("legend rows for excluded-point companions", () => {
  it("lists the real curve's companion, not the hidden channel's", () => {
    const { container } = render(<PlotLegend series={series} plotted={[0, 1]} hidden={[false, true, false, true]} />);
    const text = container.textContent ?? "";
    expect(text).toContain("R (excluded)");
    expect(text).not.toContain("Err (excluded)");
  });
});
