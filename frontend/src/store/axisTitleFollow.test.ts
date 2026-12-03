// An axis title that is its column's own name follows the plot, through the real store actions; a typed one stays; an undo
// puts the old columns and the old title back together.
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../lib/types";
import { installAxisTitleFollow } from "./axisTitleFollow";
import { useApp } from "./useApp";

const book: Dataset = {
  id: "d1", name: "Book1",
  data: {
    time: [0, 1], values: [[1, 2, 3], [4, 5, 6]], labels: ["Stress", "Strain", "D"], units: ["MPa", "", ""],
    metadata: { origin_book: "Book1", x_column_name: "A", x_column_long: "Time", x_column_unit: "s", origin_column_names: ["B", "C", "D"], origin_column_labels: ["Stress", "Strain", "D"] },
  },
};

const put = (over: Record<string, unknown> = {}) => {
  useApp.setState({ datasets: [book], activeId: "d1", xKey: null, yKeys: [0, 1], y2Keys: null, hiddenChannels: [], xAxisLabel: "", yAxisLabel: "Stress (MPa)", y2AxisLabel: "", history: [], future: [], ...over } as never);
};

describe("the axis title follows the plot", () => {
  beforeEach(() => { installAxisTitleFollow(); put(); });

  it("plotting another column renames the axis the way the column is named", () => {
    useApp.getState().setYKeys([1]);
    expect(useApp.getState().yAxisLabel).toBe("Strain");
  });

  it("hiding the first curve moves the title to the next one, and showing it again moves it back", () => {
    useApp.getState().toggleHidden(0);
    expect(useApp.getState().yAxisLabel).toBe("Strain");
    useApp.getState().toggleHidden(0);
    expect(useApp.getState().yAxisLabel).toBe("Stress (MPa)");
  });

  it("a title the user typed stays", () => {
    put({ yAxisLabel: "Maximum Stress (MPa)" });
    useApp.getState().setYKeys([1]);
    expect(useApp.getState().yAxisLabel).toBe("Maximum Stress (MPa)");
  });

  it("a blank title (the plot's own label) is left alone", () => {
    put({ yAxisLabel: "" });
    useApp.getState().setYKeys([1]);
    expect(useApp.getState().yAxisLabel).toBe("");
  });

  it("a renamed column renames its title", () => {
    useApp.setState({ datasets: [{ ...book, data: { ...book.data, labels: ["Stress, peak", "Strain", "D"], metadata: { ...book.data.metadata, origin_column_labels: ["Stress, peak", "Strain", "D"] } } }] });
    expect(useApp.getState().yAxisLabel).toBe("Stress, peak (MPa)");
  });

  it("removing the first column from the plot, with the title changed in the same step by the user, is not touched", () => {
    useApp.setState({ yKeys: [1], yAxisLabel: "Typed" });
    expect(useApp.getState().yAxisLabel).toBe("Typed");
  });

  it("the X title follows the X channel", () => {
    put({ xAxisLabel: "Time (s)", yAxisLabel: "" });
    useApp.getState().setXKey(2);
    expect(useApp.getState().xAxisLabel).toBe("D");
  });

  it("a window switch is another plot: nothing is rewritten", () => {
    useApp.setState({ focusedWindowId: "other", yKeys: [1] });
    expect(useApp.getState().yAxisLabel).toBe("Stress (MPa)");
  });

  it("undo puts the columns and the title back together, redo moves both forward", () => {
    useApp.getState().setYKeys([1]);
    expect(useApp.getState().yAxisLabel).toBe("Strain");
    useApp.getState().undo();
    expect(useApp.getState().yKeys).toEqual([0, 1]);
    expect(useApp.getState().yAxisLabel).toBe("Stress (MPa)");
    useApp.getState().redo();
    expect(useApp.getState().yKeys).toEqual([1]);
    expect(useApp.getState().yAxisLabel).toBe("Strain");
  });
});
