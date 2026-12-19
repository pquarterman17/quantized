// An error column dropped on a graph binds as the error bars of its sibling Y (one undo step), else it is a curve and says why.
import { describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";
import { addDroppedColumns } from "./columnGraphDrop";

const sheet = (id: string, labels: string[], errorRoles?: Dataset["errorRoles"]): Dataset => ({
  id,
  name: `S${id}`,
  data: { time: [0, 1, 2], values: [0, 1, 2].map((r) => labels.map((_, c) => r + c + 1)), labels, units: labels.map(() => ""), metadata: {} },
  ...(errorRoles ? { errorRoles } : {}),
});
const win = (datasetId: string): PlotWindow => ({
  id: "w1", kind: "plot", title: "", datasetId, geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 0,
  winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});
const st = () => useApp.getState();
const last = () => useToasts.getState().toasts.at(-1)?.msg;
const toasts = () => useToasts.getState().toasts.map((t) => t.msg);

function setup(datasets: Dataset[], yKeys: number[] | null): void {
  useToasts.setState({ toasts: [] });
  useApp.setState({ ...defaultPlotView(), datasets, activeId: datasets[0].id, plotWindows: [win(datasets[0].id)], focusedWindowId: "w1", history: [], future: [], yKeys });
}

describe("an error column dropped on a plain graph of its own sheet", () => {
  it("binds as error bars of the sibling Y: one undo step, named toast, no new curve", async () => {
    setup([sheet("a", ["Y", "sy"], [])], [0]);
    // the sheet's own roles say nothing: names decide (sy straight after a value column)
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, errorRoles: undefined })) }));
    expect(await addDroppedColumns("a", { datasetId: "a", cols: [1] }, null)).toBe(true);
    expect(st().yKeys).toEqual([0]);
    expect(st().datasets[0].errorRoles).toEqual([expect.objectContaining({ channel: 1, target: 0, axis: "y", side: "both" })]);
    expect(st().errKeys[0]).toBe(1);
    expect(last()).toBe("Bound sy as error bars of Y");
    expect(st().history).toHaveLength(1);
    st().undo();
    expect(st().errKeys[0]).toBeUndefined();
  });
  it("a committed role is the error bars already: said, not added as a curve", async () => {
    setup([sheet("a", ["Y", "W"], [{ channel: 1, target: 0, axis: "y", side: "both" }])], [0]);
    await addDroppedColumns("a", { datasetId: "a", cols: [1] }, "y");
    expect(st().yKeys).toEqual([0]);
    expect(last()).toBe("W is already the error bars of Y"); // the committed role already draws it
  });
  it("adds it as a curve, and says why, when its Y is not plotted", async () => {
    setup([sheet("a", ["Y", "Z", "sy"], [{ channel: 2, target: 0, axis: "y", side: "both" }])], [1]);
    await addDroppedColumns("a", { datasetId: "a", cols: [2] }, null);
    expect(st().yKeys).toEqual([1, 2]);
    expect(toasts().some((m) => m.includes("sy describes Y, which is not plotted here"))).toBe(true);
  });
  it("an ordinary column is still a curve", async () => {
    setup([sheet("a", ["Y", "Z", "sy"], [{ channel: 2, target: 0, axis: "y", side: "both" }])], [0]);
    await addDroppedColumns("a", { datasetId: "a", cols: [1] }, null);
    expect(st().yKeys).toEqual([0, 1]);
  });
  it("fails closed on a position-only pairing among two plotted curves, naming both", async () => {
    setup([sheet("a", ["Y", "Z", "sy"])], [0, 1]);
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, errorRoles: undefined })) }));
    await addDroppedColumns("a", { datasetId: "a", cols: [2] }, null);
    expect(st().errKeys[1]).toBeUndefined();
    expect(st().datasets[0].errorRoles).toBeUndefined();
    expect(toasts().some((m) => /sy could be error bars of Y or Z/.test(m))).toBe(true);
  });
  it("the X band still sets X", async () => {
    setup([sheet("a", ["Y", "sy"], [{ channel: 1, target: 0, axis: "y", side: "both" }])], [0]);
    await addDroppedColumns("a", { datasetId: "a", cols: [1] }, "x");
    expect(st().xKey).toBe(1);
  });
});
