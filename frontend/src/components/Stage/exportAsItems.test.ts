import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import { exportAsItems } from "./exportAsItems";

const labels = () => exportAsItems().flatMap((r) => ("label" in r ? [r.label] : []));
const data = { time: [1], values: [[1]], labels: ["I"], units: [""], metadata: {} };

beforeEach(() => {
  localStorage.clear();
  useApp.setState({ datasets: [{ id: "a", name: "a.csv", data }], activeId: "a" });
});

describe("the plot toolbar's Export as menu", () => {
  it("offers the two ways to export a figure, then the data", () => {
    expect(labels()).toEqual(["Quick export", "Export figure…", "Export data…", "Multi-panel figure…", expect.any(String)]);
  });

  it("names the Quick export format", () => {
    localStorage.setItem("qz.quickExport", JSON.stringify({ format: "png", last: "" }));
    expect(labels()).toContain("Quick export (PNG)");
  });
});
