import { waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { addToGraphItems } from "./addToGraphMenu";

const sheet = (id: string): Dataset => ({ id, name: `S${id}`, data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} } });
const win = (id: string, datasetId: string): PlotWindow => ({
  id, kind: "plot", title: "", datasetId, geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 0,
  winState: "normal", view: { ...defaultPlotView(), yKeys: [0] }, bg: "theme", linkGroup: null, pinned: false,
});

beforeEach(() => useApp.setState({ ...defaultPlotView(), datasets: [sheet("a"), sheet("b")], activeId: "a", plotWindows: [win("w1", "a")], history: [], future: [], yKeys: [0] }));

describe("Add to graph (column header menu)", () => {
  it("lists the open graphs and adds the columns to the one picked", async () => {
    const items = addToGraphItems(sheet("b"), [1]);
    const sub = (items[0] as { submenu: { label: string; run: () => void }[] }).submenu;
    expect(sub.map((i) => i.label)).toEqual(["Sa"]);
    sub[0].run();
    await waitFor(() => expect(useApp.getState().datasets.find((d) => d.linkedCurves)?.linkedCurves?.map((c) => [c.datasetId, c.yKey])).toEqual([["a", 0], ["b", 1]]), { timeout: 5000 });
  });
  it("is disabled with no graph open, and absent for the X column alone", () => {
    expect(addToGraphItems(sheet("b"), [-1])).toEqual([]);
    useApp.setState({ plotWindows: [] });
    expect(addToGraphItems(sheet("b"), [0])[0]).toEqual(expect.objectContaining({ disabled: true }));
  });
});
