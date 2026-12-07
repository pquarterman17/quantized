// The Place tab of the Panels window through the real store: typed numbers in percent and in the page's unit reach `panelViews[key].place`,
// a refused place says why and writes nothing, one Apply is one undo step, and "Origin's place" takes it away.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { spatialComposition } from "../../../lib/composition";
import type { SpatialPanel } from "../../../lib/multipanel";
import { panelRangeKey } from "../../../lib/panelKey";
import { useApp } from "../../../store/useApp";
import PanelsDialog from "./PanelsDialog";

const PANEL: SpatialPanel = {
  datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0, sourceFigureIds: ["a"],
  pageRect: { left: 0.1, top: 0.2, width: 0.4, height: 0.3 }, pageAspect: 2,
};
const KEY = panelRangeKey(PANEL, 0);
const place = () => useApp.getState().panelViews?.[KEY]?.place;
const type = (label: string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [{ id: "d", name: "d", data: { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} } }],
    composition: spatialComposition([PANEL]), history: [], future: [], status: "",
    pageSetup: { width: 200, height: 100, unit: "mm", margins: { left: 0, right: 0, top: 0, bottom: 0 }, aspectDerived: true },
  });
});
afterEach(cleanup);

describe("Place tab of the Panels window", () => {
  it("shows Origin's frame in percent and applies typed numbers as one undo step", () => {
    render(<PanelsDialog tab="Place" panelKey={KEY} onClose={() => undefined} />);
    expect((screen.getByLabelText("Left") as HTMLInputElement).value).toBe("10");
    expect((screen.getByLabelText("Width") as HTMLInputElement).value).toBe("40");
    type("Left", "25");
    type("Top", "10");
    fireEvent.click(screen.getByRole("button", { name: /^Apply$/ }));
    expect(place()!.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.25, 0.1, 0.4, 0.3]);
    expect(useApp.getState().history.length).toBe(1);
    useApp.getState().undo();
    expect(place()).toBeUndefined();
  });

  it("takes numbers in the page's unit, and keeps what was typed when the unit is switched", () => {
    render(<PanelsDialog tab="Place" panelKey={KEY} onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText("Units"), { target: { value: "unit" } });
    expect((screen.getByLabelText("Left") as HTMLInputElement).value).toBe("20"); // 0.1 of 200 mm
    expect((screen.getByLabelText("Top") as HTMLInputElement).value).toBe("20"); // 0.2 of 100 mm
    expect(screen.getByText(/only its proportions are/)).toBeTruthy();
    type("Width", "100");
    fireEvent.click(screen.getByRole("button", { name: /^Apply$/ }));
    expect(place()![2]).toBeCloseTo(0.5, 9);
  });

  it("refuses a place that is not valid, with the reason, and writes nothing", () => {
    render(<PanelsDialog tab="Place" panelKey={KEY} onClose={() => undefined} />);
    type("Width", "0");
    fireEvent.click(screen.getByRole("button", { name: /^Apply$/ }));
    expect(screen.getByRole("alert").textContent).toMatch(/at least 0.5 % of the page/);
    type("Width", "abc");
    fireEvent.click(screen.getByRole("button", { name: /^Apply$/ }));
    expect(screen.getByRole("alert").textContent).toMatch(/numbers/);
    expect(place()).toBeUndefined();
    expect(useApp.getState().history.length).toBe(0);
  });

  it("Origin's place takes the place away and keeps the panel's other settings", () => {
    useApp.setState({ panelViews: { [KEY]: { place: [0.2, 0.2, 0.4, 0.3], showGrid: false } } });
    render(<PanelsDialog tab="Place" panelKey={KEY} onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: /Origin.s place/ }));
    expect(useApp.getState().panelViews).toEqual({ [KEY]: { showGrid: false } });
  });

  it("an Apply that lands on Origin's own frame leaves no override", () => {
    useApp.setState({ panelViews: { [KEY]: { place: [0.2, 0.2, 0.4, 0.3] } } });
    render(<PanelsDialog tab="Place" panelKey={KEY} onClose={() => undefined} />);
    type("Left", "10");
    type("Top", "20");
    fireEvent.click(screen.getByRole("button", { name: /^Apply$/ }));
    expect(useApp.getState().panelViews).toBeUndefined();
  });
});
