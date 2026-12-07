// The Panels window through the real store: the tab it opens on, one undo step across tabs, only edited tabs are written, a refused
// tab stays open with its reason, and Cancel keeps what Apply wrote.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { spatialComposition } from "../../../lib/composition";
import type { SpatialPanel } from "../../../lib/multipanel";
import { panelRangeKey } from "../../../lib/panelKey";
import { useApp } from "../../../store/useApp";
import PanelsDialog from "./PanelsDialog";

const mk = (id: string, col: number, left: number): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 1], xLog: false, yLog: false, row: 0, col, sourceFigureIds: [id],
  pageRect: { left, top: 0.1, width: 0.35, height: 0.35 }, pageAspect: 1.5,
});
const PANELS = [mk("a", 0, 0.1), mk("b", 1, 0.55)];
const KEYS = PANELS.map((p, i) => panelRangeKey(p, i));
const ROWS = Array.from({ length: 30 }, (_v, i) => [i]);
const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [{ id: "d", name: "d", data: { time: ROWS.map((r) => r[0]), values: ROWS, labels: ["y"], units: [""], metadata: {} } }],
    composition: spatialComposition(PANELS), history: [], future: [], status: "",
  });
});
afterEach(cleanup);

describe("Panels window", () => {
  it("opens on the asked tab, and every tab is reachable", () => {
    render(<PanelsDialog tab="Place" panelKey={KEYS[1]} onClose={() => undefined} />);
    expect(screen.getByRole("tab", { name: "Place" }).getAttribute("aria-selected")).toBe("true");
    expect((screen.getByLabelText("Left") as HTMLInputElement).value).toBe("55");
    tab("Grid");
    expect(screen.getByLabelText("Rows")).toBeTruthy();
    tab("Row range");
    expect(screen.getByLabelText(/Rows from/)).toBeTruthy();
  });

  it("OK writes the edited tabs as ONE undo step and leaves an untouched tab alone", () => {
    let closed = false;
    render(<PanelsDialog tab="Row range" panelKey={KEYS[0]} onClose={() => { closed = true; }} />);
    fireEvent.change(screen.getByLabelText(/Rows from/), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/^to/), { target: { value: "9" } });
    tab("Place");
    fireEvent.change(screen.getByLabelText("Left"), { target: { value: "20" } });
    click(/^OK$/);
    expect(closed).toBe(true);
    expect(useApp.getState().panelRowRanges?.[KEYS[0]]).toEqual({ from: 2, to: 8 });
    expect(useApp.getState().panelViews?.[KEYS[0]]?.place?.[0]).toBeCloseTo(0.2, 9);
    expect(useApp.getState().panelViews?.[KEYS[1]]).toBeUndefined(); // the Grid tab was never touched
    expect(useApp.getState().history.length).toBe(1);
    useApp.getState().undo();
    expect(useApp.getState().panelRowRanges).toBeUndefined();
    expect(useApp.getState().panelViews?.[KEYS[0]]?.place).toBeUndefined();
  });

  it("Apply keeps the window open on the tab the user is on; Cancel keeps what was applied", () => {
    let closed = false;
    render(<PanelsDialog tab="Place" panelKey={KEYS[0]} onClose={() => { closed = true; }} />);
    fireEvent.change(screen.getByLabelText("Top"), { target: { value: "30" } });
    click(/^Apply$/);
    expect(closed).toBe(false);
    expect(screen.getByRole("tab", { name: "Place" }).getAttribute("aria-selected")).toBe("true");
    expect(useApp.getState().panelViews?.[KEYS[0]]?.place?.[1]).toBeCloseTo(0.3, 9);
    fireEvent.change(screen.getByLabelText("Top"), { target: { value: "50" } });
    click(/^Cancel$/);
    expect(closed).toBe(true);
    expect(useApp.getState().panelViews?.[KEYS[0]]?.place?.[1]).toBeCloseTo(0.3, 9);
  });

  it("a tab that is refused stays open on that tab with the reason, and nothing closes", () => {
    let closed = false;
    render(<PanelsDialog tab="Row range" panelKey={KEYS[0]} onClose={() => { closed = true; }} />);
    tab("Place");
    fireEvent.change(screen.getByLabelText("Width"), { target: { value: "abc" } });
    tab("Row range");
    click(/^OK$/);
    expect(closed).toBe(false);
    expect(screen.getByRole("tab", { name: "Place" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("alert").textContent).toMatch(/numbers/);
    expect(useApp.getState().history.length).toBe(0);
  });

  it("choosing another panel is refused while there are unapplied edits, with the reason", () => {
    render(<PanelsDialog tab="Place" panelKey={KEYS[0]} onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText("Left"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Panel"), { target: { value: KEYS[1] } });
    expect(screen.getByRole("status").textContent).toMatch(/Apply or cancel/);
    expect((screen.getByLabelText("Panel") as HTMLSelectElement).value).toBe(KEYS[0]);
  });
});
