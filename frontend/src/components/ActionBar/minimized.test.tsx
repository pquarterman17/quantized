// @vitest-environment jsdom
// A minimized graph is counted on the Action bar and restored from there.

import { fireEvent, render, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import { useApp } from "../../store/useApp";
import ActionBarRow from "./ActionBarRow";
import { bar, openBarMenu, row } from "./barTestkit";

const win = (id: string, winState: PlotWindow["winState"]) =>
  ({ id, kind: "plot", title: `Graph ${id}`, datasetId: null, view: defaultPlotView(), z: 1, winState, bg: "theme", linkGroup: null, linkYGroup: null, pinned: false, geometry: { x: 0, y: 0, w: 400, h: 300 } }) as PlotWindow;

beforeEach(() => useApp.setState({ plotWindows: [win("a", "normal"), win("b", "minimized")] }));

describe("minimized graphs", () => {
  it("are counted on the bar without opening a menu, and restored from the count", () => {
    render(<ActionBarRow title="Graph a" groups={[]} right={[]} steps={[]} />);
    expect(within(bar()).getByRole("button", { name: "1 minimized" }).textContent).toContain("1 minimized");
    openBarMenu("1 minimized");
    fireEvent.click(row("Restore Graph b"));
    expect(useApp.getState().plotWindows[1].winState).not.toBe("minimized");
    expect(within(bar()).queryByRole("button", { name: /minimized/ })).toBeNull();
  });

  it("show no count while none is, or with no desk on screen", () => {
    render(<ActionBarRow title="Graph a" groups={[]} right={[]} steps={[]} idle />);
    expect(within(bar()).queryByRole("button", { name: /minimized/ })).toBeNull();
  });
});
