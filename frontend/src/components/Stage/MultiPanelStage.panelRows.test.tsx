// Per-panel row windows on a page of panels drawn from other sheets (ROW_RANGE_CONTRACT 3.6), driven the way the user does:
// double-click a panel, type "Rows from / to" in its popup, press OK. The page is the real stage, the popup the real
// `FigureDialogs` host, the windows the real store. Each number is a plain selection of the sheet's rows.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import { setPlotRowRange } from "../../store/plotRowRangeSet";
import FigureDialogs from "../overlays/figuredialogs/FigureDialogs";
import MultiPanelStage from "./MultiPanelStage";

const { created, MockUPlot } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  const plots = livePlots<{ data: unknown[][] }>();
  const created = plots.live;
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(_opts: unknown, data: unknown[][]) {
      plots.add(this, { data });
    }
    destroy(): void {
      plots.drop(this);
    }
    setSize(): void {}
    setScale(): void {}
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

const N = 200;
const sheet = (id: string, scale: number, excluded?: number[]): Dataset => ({
  id, name: `${id}.csv`, excludedRows: excluded,
  data: { time: Array.from({ length: N }, (_v, r) => r), values: Array.from({ length: N }, (_v, r) => [scale * r]), labels: ["y"], units: [""], metadata: {} },
});
const panel = (datasetId: string, col: number, fig: string) => ({
  datasetId, xKey: null, yKeys: [0], xLim: [0, 2] as [number, number], yLim: [1, 3] as [number, number], xLog: false, yLog: false, row: 0, col, sourceFigureIds: [fig],
});
const rowsIn = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_v, i) => from + i);

function App({ composition }: { composition: ReturnType<typeof spatialComposition> }) {
  return (<><MultiPanelStage composition={composition} /><FigureDialogs /></>);
}

/** The last drawn uPlot whose y is `scale` times its sheet row (each sheet has its own scale, so this names the panel). */
const drawnFor = (scale: number) =>
  [...created].reverse().find((c) => {
    const ys = (c.data[1] as (number | null)[]).filter((v): v is number => v !== null);
    return ys.length > 1 && ys[1] - ys[0] === scale;
  })!;
const xsOf = (scale: number) => drawnFor(scale).data[0] as number[];

let composition: ReturnType<typeof spatialComposition>;
beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
  composition = spatialComposition([panel("d1", 0, "Graph1/a"), panel("d2", 1, "Graph1/b")]);
  useApp.setState({
    datasets: [sheet("d1", 2), sheet("d2", 3, [25])], activeId: "d1", xKey: null, yKeys: [0], stackMode: true, history: [], future: [], status: "",
    composition, excludedDisplay: "hide",
    plotWindows: [{ id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 0, y: 0, w: 480, h: 360 }, z: 0, winState: "normal", bg: "theme", linkGroup: null, pinned: false, view: defaultPlotView() }],
    focusedWindowId: "w1",
  });
  useFigureDialog.setState({ open: null });
});
afterEach(() => cleanup());

async function setViaPopup(cellIndex: number, from: string, to: string): Promise<void> {
  const cells = document.querySelectorAll(".qzk-spatial-panel");
  fireEvent.doubleClick(cells[cellIndex]);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("heading").textContent).toBe("Panels");
  fireEvent.change(within(dialog).getByLabelText(/Rows from/), { target: { value: from } });
  fireEvent.change(within(dialog).getByLabelText(/^to/), { target: { value: to } });
  fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

describe("a panel's own row window", () => {
  it("double-click a panel of another sheet, type rows 21 to 44, OK: it draws those rows (its exclusion masked), the other panel all of its rows", async () => {
    render(<App composition={composition} />);
    await waitFor(() => expect(created.length).toBe(2));
    await setViaPopup(1, "21", "44");
    await waitFor(() => expect(xsOf(3)).toHaveLength(24));
    const second = drawnFor(3);
    expect(second.data[0]).toEqual(rowsIn(20, 43)); // the x column of the window's rows
    expect((second.data[1] as (number | null)[]).filter((v) => v != null)).toEqual(rowsIn(20, 43).filter((r) => r !== 25).map((r) => 3 * r));
    expect(xsOf(2)).toHaveLength(N); // the panel of the plot's own sheet: untouched
    const chip = screen.getByRole("button", { name: /panel 2/ });
    expect(chip.textContent).toContain("panel 2 · rows 21-44 of 200");
    expect(useApp.getState().panelRowRanges).toEqual({ "fig:Graph1/b@d2": { from: 20, to: 43 } });
    expect(useApp.getState().status).toMatch(/panel 2 draws rows 21-44 of “d2.csv”/);
  });

  it("the plot's window still cuts only the panels of its own sheet, and a panel's own window beats it", async () => {
    render(<App composition={composition} />);
    await waitFor(() => expect(created.length).toBe(2));
    await act(async () => setPlotRowRange({ from: 0, to: 9 }));
    await setViaPopup(1, "21", "44");
    await waitFor(() => expect(xsOf(3)).toHaveLength(24));
    expect(xsOf(2)).toHaveLength(10);
  });

  it("an entry that is not a window of the sheet is refused in the popup, with nothing set", async () => {
    render(<App composition={composition} />);
    await waitFor(() => expect(created.length).toBe(2));
    fireEvent.doubleClick(document.querySelectorAll(".qzk-spatial-panel")[1]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Rows from/), { target: { value: "21" } });
    fireEvent.change(within(dialog).getByLabelText(/^to/), { target: { value: "999" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/Not applied: enter both rows \(1 to 200\)/);
    expect(useApp.getState().panelRowRanges).toBeUndefined();
    expect(screen.queryByRole("dialog")).not.toBeNull();
  });

  it("clearing both fields draws every row again; one undo brings the window back", async () => {
    render(<App composition={composition} />);
    await waitFor(() => expect(created.length).toBe(2));
    await setViaPopup(1, "21", "44");
    await setViaPopup(1, "", "");
    await waitFor(() => expect(xsOf(3)).toHaveLength(N));
    expect(useApp.getState().panelRowRanges).toBeUndefined();
    act(() => useApp.getState().undo());
    await waitFor(() => expect(xsOf(3)).toHaveLength(24));
  });

  it("a window the sheet no longer holds is not applied: the panel draws every row and its chip says why", async () => {
    useApp.setState({ panelRowRanges: { "fig:Graph1/b@d2": { from: 20, to: 999 } } });
    render(<App composition={composition} />);
    await waitFor(() => expect(created.length).toBe(2));
    expect(xsOf(3)).toHaveLength(N);
    const chip = screen.getByRole("button", { name: /panel 2/ });
    expect(chip.textContent).toContain("rows 21-1000 not applied");
    expect(chip.getAttribute("title")).toMatch(/beyond the worksheet's 200 rows/);
  });

  it("a row insert above the window moves it and the panel follows; the window of a vanished panel is dropped with a status", async () => {
    render(<App composition={composition} />);
    await waitFor(() => expect(created.length).toBe(2));
    await setViaPopup(1, "21", "44");
    await act(async () => useApp.getState().insertRows("d2", 0, 2));
    expect(useApp.getState().panelRowRanges).toEqual({ "fig:Graph1/b@d2": { from: 22, to: 45 } });
    await waitFor(() => expect(screen.getByRole("button", { name: /panel 2/ }).textContent).toContain("rows 23-46 of 202"));
    const next = spatialComposition([panel("d1", 0, "Graph1/a")]); // the second panel is gone from the page
    useApp.setState({ composition: next });
    cleanup();
    render(<App composition={next} />);
    await waitFor(() => expect(useApp.getState().panelRowRanges).toBeUndefined());
    expect(useApp.getState().status).toMatch(/1 panel row range was dropped/);
  });
});
