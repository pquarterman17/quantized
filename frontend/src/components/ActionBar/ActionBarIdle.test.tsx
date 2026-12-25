// @vitest-environment jsdom
// The bar while the Library tiles or the Quick Figure Builder stand where the windows were: it acts on no graph, and
// Undo still works.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useHistoryCommands } from "../history/useHistoryCommands";
import { IdleActionBar } from "../workshops/windowlayout/LayoutHost";
import { bar } from "./barTestkit";

const s = () => useApp.getState();
const ds = { id: "one", name: "one.csv", data: { time: [0, 1], values: [[1], [2]], labels: ["Y1"], units: [""], metadata: {} } } as Dataset;
const win = { id: "a", kind: "plot", title: "Graph a", datasetId: "one", view: defaultPlotView(), z: 1, winState: "normal", bg: "theme", linkGroup: null, linkYGroup: null, pinned: false, geometry: { x: 0, y: 0, w: 400, h: 300 } } as PlotWindow;
const btn = (name: string) => within(bar()).getByRole("button", { name });

beforeEach(() => {
  useApp.setState({
    ...defaultPlotView(), datasets: [ds], activeId: "one", plotWindows: [win], focusedWindowId: "a", layoutMode: "windows",
    quickFigureBuilderDatasetId: null, history: [], future: [], plotTool: "pointer", drawShapeKind: null, status: "",
  });
});

describe("the idle Action bar", () => {
  it("edits no hidden graph, and says why", () => {
    s().setStackMode(false);
    useApp.setState({ polarMode: true, history: [] });
    render(<IdleActionBar />);
    expect(screen.getByTestId("bar-target").textContent).not.toBe("Graph a");
    for (const name of ["Pan", "Log Y", "Log X", "Layout"]) {
      expect(btn(name).getAttribute("aria-disabled"), name).toBe("true");
      fireEvent.click(btn(name));
    }
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(s().yScale).toBe("linear");
    expect(s().polarMode).toBe(true);
    expect(s().plotTool).toBe("pointer");
    expect(btn("Pan").getAttribute("data-tip-desc")).toBe("Close the Library tiles to work on a graph");
  });

  it("names the Quick Figure Builder when that is what hides the windows", () => {
    useApp.setState({ quickFigureBuilderDatasetId: "one" });
    render(<IdleActionBar />);
    expect(btn("Pan").getAttribute("data-tip-desc")).toBe("Close the Quick Figure Builder to work on a graph");
  });

  it("can still undo", async () => {
    s().setYScale("log");
    render(<IdleActionBar />);
    const undo = await waitFor(() => {
      const found = within(bar()).getByRole("button", { name: /^Undo/ });
      expect(found.getAttribute("aria-disabled")).toBeNull();
      return found;
    });
    fireEvent.click(undo);
    await waitFor(() => expect(s().yScale).toBe("linear"));
  });

  it("takes one step per key press when a second history listener is mounted", () => {
    function Second() {
      useHistoryCommands();
      return null;
    }
    s().setXScale("log");
    s().setYScale("log");
    render(<><IdleActionBar /><Second /></>);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect([s().xScale, s().yScale]).toEqual(["log", "linear"]);
  });
});
