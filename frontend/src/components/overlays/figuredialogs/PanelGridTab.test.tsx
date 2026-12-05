// The Grid tab of the Panels window through the real store: the grid read off the page, a spanning panel and ratios reach each panel's
// place as ONE undo step, an overlap is refused with the reason and writes nothing, and an inset is left to its parent.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { spatialComposition } from "../../../lib/composition";
import type { SpatialPanel } from "../../../lib/multipanel";
import { panelRangeKey } from "../../../lib/panelKey";
import { useApp } from "../../../store/useApp";
import PanelsDialog from "./PanelsDialog";

const mk = (id: string, row: number, col: number, r: [number, number, number, number], more: Partial<SpatialPanel> = {}): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 1], xLog: false, yLog: false, row, col, sourceFigureIds: [id],
  pageRect: { left: r[0], top: r[1], width: r[2], height: r[3] }, pageAspect: 1.5, ...more,
});
const PANELS = [mk("a", 0, 0, [0.1, 0.1, 0.35, 0.35]), mk("b", 0, 1, [0.55, 0.1, 0.35, 0.35]), mk("c", 1, 0, [0.1, 0.55, 0.35, 0.35]), mk("d", 1, 1, [0.55, 0.55, 0.35, 0.35]), mk("i", 0, 0, [0.15, 0.15, 0.1, 0.1], { inset: { parent: 0 } })];
const KEYS = PANELS.map((p, i) => panelRangeKey(p, i));
const placeOf = (i: number) => useApp.getState().panelViews?.[KEYS[i]]?.place;
const type = (label: string, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
const apply = () => fireEvent.click(screen.getByRole("button", { name: /^Apply$/ }));

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [{ id: "d", name: "d", data: { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} } }],
    composition: spatialComposition(PANELS), history: [], future: [], status: "",
  });
});
afterEach(cleanup);

describe("Grid tab of the Panels window", () => {
  it("reads the page's own grid and changes nothing when applied untouched", () => {
    render(<PanelsDialog tab="Grid" onClose={() => undefined} />);
    expect((screen.getByLabelText("Rows") as HTMLInputElement).value).toBe("2");
    expect((screen.getByLabelText("Column widths") as HTMLInputElement).value).toBe("1, 1");
    expect(screen.queryByLabelText(/Panel 5 /)).toBeNull(); // the inset is no grid cell
    apply();
    expect(KEYS.map((_k, i) => placeOf(i))).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it("spans a panel over a column and applies the width ratios as one undo step", () => {
    render(<PanelsDialog tab="Grid" onClose={() => undefined} />);
    type("Panel 4 column", "1"); // d moves under c: overlap, refused first
    expect(screen.getByRole("status").textContent).toMatch(/overlaps/);
    expect(screen.getByRole("status").textContent).toBeTruthy();
    type("Rows", "3");
    type("Panel 3 columns spanned", "2");
    type("Panel 3 row", "2");
    type("Panel 4 row", "3");
    type("Panel 4 column", "2");
    type("Column widths", "1, 3");
    expect(screen.queryByRole("status")).toBeNull();
    apply();
    expect(screen.queryByRole("alert")?.textContent).toBeUndefined();
    expect(placeOf(2)![2]).toBeGreaterThan(placeOf(0)![2] * 2); // c spans both columns
    expect(placeOf(0)![2]).toBeLessThan(placeOf(1)![2]);
    expect(placeOf(4)).toBeUndefined();
    expect(useApp.getState().history.length).toBe(1);
    useApp.getState().undo();
    expect(placeOf(0)).toBeUndefined();
  });

  it("refuses ratios that do not read, with the reason, and writes nothing", () => {
    render(<PanelsDialog tab="Grid" onClose={() => undefined} />);
    type("Column widths", "1, x");
    expect(screen.getByRole("status").textContent).toMatch(/column ratios/);
    apply();
    expect(screen.getByRole("alert").textContent).toMatch(/Not applied/);
    expect(useApp.getState().history.length).toBe(0);
  });
});

describe("Grid tab of the Panels window: room for the text", () => {
  it("warns when the gaps leave no room for tick numbers and titles", () => {
    render(<PanelsDialog tab="Grid" onClose={() => undefined} />);
    type("Gap, rows %", "2");
    expect(screen.getByText(/Rows closer than 6 %/)).toBeTruthy();
    type("Gap, rows %", "8");
    expect(screen.queryByText(/Rows closer than/)).toBeNull();
    type("Gap, columns %", "3");
    expect(screen.getByText(/Columns closer than 8 %/)).toBeTruthy();
  });
});
