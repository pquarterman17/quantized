// Type > Text on a column the plot draws (W13): the curve is gone, and the status line and the legend row say why.

import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { setColumnsType } from "../../store/columnTypeSet";
import { useApp } from "../../store/useApp";
import PlotLegend from "./PlotLegend";

const opts = () => ({ show: String, mark: "." as const, textCodes: [] as string[] });

beforeEach(() => {
  useApp.setState({
    datasets: [{ id: "w", name: "t", data: { time: [1, 2], values: [[1, 5], [2, 6]], labels: ["A", "B"], units: ["", ""], metadata: {} } }],
    activeId: "w", history: [], future: [], status: "", xKey: null, yKeys: null, hiddenChannels: [], seriesLabels: {},
  });
});

describe("a Text column the graph used", () => {
  it("the status line says the curve is no longer drawn, and the legend row says it is text", () => {
    setColumnsType("w", [0], "text", opts);
    expect(useApp.getState().status).toMatch(/"A" is text and no longer drawn in the graph/);
    const { container } = render(<PlotLegend series={[{ label: "A", unit: "" }, { label: "B", unit: "" }]} plotted={[0, 1]} hidden={[false, false]} />);
    const rows = [...container.querySelectorAll(".qzk-legend .it")].map((r) => r.textContent);
    expect(rows[0]).toContain("A (text, not plotted)");
    expect(rows[1]).not.toContain("text");
  });

  it("Text and numbers keeps the curve and says its text cells are left out", () => {
    setColumnsType("w", [0], "mixed", opts);
    expect(useApp.getState().status).toMatch(/the text cells of "A" are left out of the graph/);
    const { container } = render(<PlotLegend series={[{ label: "A", unit: "" }]} plotted={[0]} hidden={[false]} />);
    expect(container.querySelector(".qzk-legend")?.textContent).not.toContain("not plotted");
  });
});
