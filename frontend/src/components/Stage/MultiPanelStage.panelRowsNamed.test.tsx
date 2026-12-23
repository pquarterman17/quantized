// A panel's window that follows a NAMED range (ROW_RANGE_CONTRACT 3.6 P2 + 5.2), driven the way the user does: double-click a
// panel, pick the named range in its popup, press OK. The page is the real stage, the popup the real `FigureDialogs` host,
// the named range the real store. The rows are a plain selection of the sheet's rows.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import { defineNamedRange, removeNamedRange, retargetNamedRange } from "../../store/namedRanges";
import { resetRangeLinkSyncForTests } from "../../store/rangeLinkSync";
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
  resetRangeLinkSyncForTests();
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
  composition = spatialComposition([panel("d1", 0, "Graph1/a"), panel("d2", 1, "Graph1/b")]);
  useApp.setState({
    datasets: [sheet("d1", 2), sheet("d2", 3, [25])], activeId: "d1", xKey: null, yKeys: [0], stackMode: true, history: [], future: [], status: "",
    composition, excludedDisplay: "hide", namedRanges: [],
    plotWindows: [{ id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 0, y: 0, w: 480, h: 360 }, z: 0, winState: "normal", bg: "theme", linkGroup: null, pinned: false, view: defaultPlotView() }],
    focusedWindowId: "w1",
  });
  useFigureDialog.setState({ open: null });
});
afterEach(() => cleanup());


let rangeId = "";
async function pickNamed(cellIndex: number, label: string): Promise<void> {
  fireEvent.doubleClick(document.querySelectorAll(".qzk-spatial-panel")[cellIndex]);
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText(/Named range/), { target: { value: label } });
  expect((within(dialog).getByLabelText(/Rows from/) as HTMLInputElement).disabled).toBe(true);
  fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}
const chip = () => screen.getByRole("button", { name: /panel 2/ }).textContent;

describe("a panel's window that follows a named range", () => {
  beforeEach(() => {
    const made = defineNamedRange({ name: "Base", scope: "sheet", datasetId: "d2", cols: [0], rows: { from: 20, to: 43 } });
    rangeId = made.ok ? made.id : "";
  });

  it("only the panel's own sheet's ranges are offered; picking one draws its rows and the chip names it", async () => {
    defineNamedRange({ name: "Elsewhere", scope: "sheet", datasetId: "d1", cols: [0], rows: { from: 1, to: 3 } });
    render(<App composition={composition} />);
    await waitFor(() => expect(created.length).toBe(2));
    fireEvent.doubleClick(document.querySelectorAll(".qzk-spatial-panel")[1]);
    await screen.findByRole("dialog");
    const options = within(screen.getByLabelText(/Named range/)).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["(rows typed below)", "Base"]);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await pickNamed(1, rangeId);
    await waitFor(() => expect(xsOf(3)).toHaveLength(24));
    expect(xsOf(3)).toEqual(rowsIn(20, 43));
    expect(chip()).toContain("panel 2 · Base: rows 21-44 of 200");
    expect(useApp.getState().status).toMatch(/panel 2 follows named range “Base”/);
  });

  it("follows a retarget and a row insert, and a deleted range draws no rows (not every row), with the reason on the chip", async () => {
    render(<App composition={composition} />);
    await waitFor(() => expect(created.length).toBe(2));
    await pickNamed(1, rangeId);
    await waitFor(() => expect(xsOf(3)).toHaveLength(24));
    act(() => void retargetNamedRange(rangeId, { datasetId: "d2", cols: [0], rows: { from: 0, to: 9 } }));
    await waitFor(() => expect(xsOf(3)).toEqual(rowsIn(0, 9)));
    await act(async () => useApp.getState().insertRows("d2", 0, 2));
    await waitFor(() => expect(chip()).toContain("Base: rows 3-12 of 202"));
    act(() => void removeNamedRange(rangeId, { confirmed: true }));
    await waitFor(() => expect(chip()).toContain("Base: no rows"));
    expect(screen.getByRole("button", { name: /panel 2/ }).getAttribute("title")).toMatch(/the named range was removed/);
    act(() => useApp.getState().undo());
    await waitFor(() => expect(chip()).toContain("Base: rows 3-12 of 202"));
  });
});
