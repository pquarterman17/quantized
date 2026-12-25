// The Data filter's "Hide filtered rows on the plot" tick, through the real panel and the real store (audit row C62).
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { hiddenOnPlot } from "../../../lib/rowstate";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import DataFilterPanel from "./DataFilterPanel";

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5],
  values: [[10], [16], [22], [28], [34], [40]],
  labels: ["val"],
  units: [""],
  metadata: { x_column_name: "T" },
};
const ds = () => useApp.getState().datasets.find((d) => d.id === "d1")!;

beforeEach(() => {
  useApp.setState({ datasets: [{ id: "d1", name: "run.dat", data: DATA }], activeId: "d1", dataFilterOpen: true, history: [], future: [] });
});

describe("hide filtered rows on the graph", () => {
  it("is disabled, with the reason, until a filter is set; off by default", () => {
    render(<DataFilterPanel />);
    const box = screen.getByLabelText("Hide filtered rows on the graph") as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(box.checked).toBe(false);
    expect(ds().filterHide).toBeUndefined();
  });

  it("ticking it hides the filtered rows from the graph only, in one undo step; clearing the filter resets it", () => {
    useApp.getState().setDatasetFilter("d1", [{ col: 0, kind: "range", min: 15, max: 35 }]);
    render(<DataFilterPanel />);
    const box = screen.getByLabelText("Hide filtered rows on the graph") as HTMLInputElement;
    expect(box.disabled).toBe(false);
    expect([...hiddenOnPlot(ds())]).toEqual([]);
    fireEvent.click(box);
    expect(ds().filterHide).toBe(true);
    expect([...hiddenOnPlot(ds())].sort()).toEqual([0, 5]);
    useApp.getState().undo();
    expect(ds().filterHide).toBeUndefined();
    expect(ds().filter).toHaveLength(1); // one step took back the tick, not the filter
    fireEvent.click(box);
    useApp.getState().clearDatasetFilter("d1");
    expect(ds().filterHide).toBeUndefined();
  });
});
