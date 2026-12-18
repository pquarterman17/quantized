// A press on a legend row of an unfocused window must be able to become a drag: the window is focused on RELEASE (a
// click), never on press (which would swap the read-only legend for the live one and unmount the pressed row), and a
// drag that starts from the row leaves it unfocused until the drop (store/legendMoveDrop focuses the source then).

import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView } from "../../lib/plotview";
import { legendDrag } from "../../lib/legendDrag";
import type { Dataset } from "../../lib/types";
import BackgroundLegend from "./BackgroundLegend";
import { deferFocusOnLegendPress } from "./legendPressFocus";

const dataset: Dataset = { id: "d1", name: "a.csv", data: { time: [0, 1], values: [[1, 2], [2, 3]], labels: ["A", "B"], units: ["", ""], metadata: {} } };
const legend = (windowId?: string, over: Partial<ReturnType<typeof defaultPlotView>> = {}) => (
  <BackgroundLegend
    dataset={dataset} view={{ ...defaultPlotView(), ...over }} series={[{ label: "A", unit: "" }, { label: "B", unit: "" }]}
    plotted={[0, 1]} isDarkBg staggeredRows={0} windowId={windowId}
  />
);

afterEach(() => document.dispatchEvent(new Event("dragend")));

describe("the unfocused window's legend rows", () => {
  it("are draggable, carrying the channel and the window, once the window is named", () => {
    const { container } = render(legend("w1"));
    const rows = [...container.querySelectorAll<HTMLElement>(".qzk-legend .it[draggable=true]")];
    expect(rows).toHaveLength(2);
    const types: Record<string, string> = {};
    fireEvent.dragStart(rows[1], { dataTransfer: { setData: (k: string, v: string) => (types[k] = v), effectAllowed: "" } });
    expect(JSON.parse(Object.values(types)[0])).toMatchObject({ datasetId: "d1", channel: 1 });
    expect(legendDrag()).toMatchObject({ datasetId: "d1", channel: 1, windowId: "w1", plotted: [0, 1] });
  });
  it("stay read-only without a window, and in a static (imported) legend", () => {
    expect(render(legend()).container.querySelector("[draggable=true]")).toBeNull();
    expect(render(legend("w1", { legendStatic: true })).container.querySelector("[draggable=true]")).toBeNull();
  });
});

describe("deferFocusOnLegendPress", () => {
  const row = () => {
    const { container } = render(legend("w1"));
    return container.querySelector<HTMLElement>(".qzk-legend .it")!;
  };
  it("is not taken for a press elsewhere (the frame focuses as before)", () => {
    const focus = vi.fn();
    expect(deferFocusOnLegendPress({ target: document.body }, focus)).toBe(false);
    expect(focus).not.toHaveBeenCalled();
  });
  it("focuses on release when the press was a click", () => {
    const focus = vi.fn();
    expect(deferFocusOnLegendPress({ target: row() }, focus)).toBe(true);
    expect(focus).not.toHaveBeenCalled();
    document.dispatchEvent(new Event("pointerup"));
    expect(focus).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("pointerup")); // once
    expect(focus).toHaveBeenCalledTimes(1);
  });
  it("never focuses when the press became a drag", () => {
    const focus = vi.fn();
    deferFocusOnLegendPress({ target: row() }, focus);
    document.dispatchEvent(new Event("dragstart"));
    document.dispatchEvent(new Event("pointerup"));
    expect(focus).not.toHaveBeenCalled();
  });
});
