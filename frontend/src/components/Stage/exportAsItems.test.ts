import { beforeEach, describe, expect, it } from "vitest";

import { forgetFigureExports, rememberFigureExport } from "../../lib/exportAgain";
import { useApp } from "../../store/useApp";
import { exportAsItems } from "./exportAsItems";

const labels = () => exportAsItems().flatMap((r) => ("label" in r ? [r.label] : []));
const data = { time: [1], values: [[1]], labels: ["I"], units: [""], metadata: {} };

beforeEach(() => {
  forgetFigureExports();
  useApp.setState({ datasets: [{ id: "a", name: "a.csv", data }], activeId: "a" });
});

describe("the plot toolbar's Export as menu", () => {
  it("offers the figure, its formats and the data under their command names", () => {
    expect(labels()).toEqual(["Export figure…", "Export figure again", "As PDF…", "As SVG…", "As PNG…", "Export data…", "Multi-panel figure…", expect.any(String)]);
  });

  it("names the format of the last export", () => {
    rememberFigureExport(useApp.getState(), { fmt: "png", run: () => {} });
    expect(labels()).toContain("Export figure again as PNG");
  });
});
