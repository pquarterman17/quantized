// Plan item 53 (P35, P48, S28): the page's axis settings on a statistics plot, through the PATH THE USER TAKES: a real
// double-click on the real Stat stage's axis band opens the real Axis popup, the popup's Apply writes the window's own
// PlotView fields, the stage hands the painter the ONE object `lib/statAxisView` builds from them, and the export request
// carries that same object (`tests/fixtures/wire/stat_axes.json`; Python half `tests/test_stat_axes_export.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { activeStatExporter } from "../../lib/statStageBridge";
import type { DataStruct, Dataset } from "../../lib/types";
import FigureDialogs from "../overlays/figuredialogs/FigureDialogs";
import { useFigureDialog } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import { draw } from "./statRender";
import StatStage from "./StatStage";

vi.mock("../../lib/api/figures", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportStatplotFigure: vi.fn(), exportCategoricalFigure: vi.fn() }));
vi.mock("./statRender", async (importOriginal) => ({ ...(await importOriginal<typeof import("./statRender")>()), draw: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_axes.json"), "utf-8")) as { fields: Record<string, unknown>; view: unknown };
const rows = Array.from({ length: 12 }, (_, i) => [i % 2, 1 + i * 0.6 + (i % 3), 2 + i]);
const DS: Dataset = {
  id: "sa", name: "flat.csv",
  data: { time: rows.map((_, i) => i), values: rows, labels: ["grp", "v", "w"], units: ["", "", ""], metadata: {}, cat_levels: { 0: ["A", "B"] } } as DataStruct,
};
const lastDraw = () => {
  const calls = vi.mocked(draw).mock.calls;
  return calls.length ? (calls[calls.length - 1][2] as { mode: string; axes?: { y: { lim: unknown; title: string }; x: { title: string } } } | null) : null;
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  const init = useApp.getInitialState();
  useFigureDialog.setState({ open: null });
  useApp.setState({
    ...init, datasets: [DS], activeId: "sa", yKeys: [1], statMode: true, statPicks: { mode: "box" }, history: [], future: [],
  } as never);
});

async function mounted() {
  render(<><StatStage /><FigureDialogs /></>);
  await waitFor(() => expect(lastDraw()?.mode).toBe("box"));
}

/** The host the double-click lands on: jsdom measures 0 x 0, so the painters' own 600 x 400 fallback frame is the one in use. */
const host = () => document.querySelector("[data-axis-edit]") as HTMLElement;

describe("a statistics plot nobody touched", () => {
  it("is handed no axis settings and its export request carries none", async () => {
    render(<StatStage />);
    await waitFor(() => expect(lastDraw()?.mode).toBe("box"));
    expect(lastDraw()?.axes).toBeUndefined();
    await act(async () => { await activeStatExporter({ polarMode: false, statMode: true })!("svg"); });
    expect(vi.mocked(exportStatplotFigure).mock.calls[0][0]).not.toHaveProperty("stat_axes");
  });
});

describe("the real stage, the real popup, the real export", () => {
  it("a double-click on the vertical axis opens its popup; Apply reaches the painter and the request as one object", async () => {
    render(<><StatStage /><FigureDialogs /></>);
    await waitFor(() => expect(lastDraw()?.mode).toBe("box"));
    expect(host()).not.toBeNull();
    fireEvent.doubleClick(host(), { clientX: 10, clientY: 200 }); // left of the plot rectangle: the vertical axis (its numbers: the Tick labels tab, greyed out here, so the popup shows its first)
    expect(useFigureDialog.getState().open).toEqual({ kind: "axis", axis: "y", tab: "labels" });
    const dlg = await screen.findByRole("dialog");
    expect(dlg).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Y axis From"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Y axis To"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("Y axis Major increment"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useApp.getState().yLim).toEqual([0, 20]);
    await waitFor(() => expect(lastDraw()?.axes?.y.lim).toEqual([0, 20]));
    const axes = lastDraw()?.axes;
    await act(async () => { await activeStatExporter({ polarMode: false, statMode: true })!("svg"); });
    const spec = vi.mocked(exportStatplotFigure).mock.calls[0][0] as unknown as { stat_axes: unknown };
    expect(spec.stat_axes).toEqual(axes); // the same object the painter was given
  });

  it("a double-click under the plot opens the horizontal axis, inside it opens nothing", async () => {
    await mounted();
    fireEvent.doubleClick(host(), { clientX: 300, clientY: 150 });
    expect(useFigureDialog.getState().open).toBeNull();
    fireEvent.doubleClick(host(), { clientX: 300, clientY: 390 });
    expect(useFigureDialog.getState().open).toEqual({ kind: "axis", axis: "x", tab: "labels" });
  });

  it("the popup greys a field this plot type cannot draw, with the reason, and leaves the others open", async () => {
    await mounted();
    fireEvent.doubleClick(host(), { clientX: 10, clientY: 200 });
    await screen.findByRole("dialog");
    expect(screen.getByLabelText("Y axis Type")).toBeEnabled(); // a box draws on a log scale
    expect([...screen.getByLabelText("Y axis Type").querySelectorAll("option")].map((o) => o.value)).toEqual(["linear", "log", "ln", "log2"]);
    expect(screen.getByLabelText("Y axis Anchor ticks at").getAttribute("title")).toMatch(/not drawn on statistics plots/i);
    expect(screen.getByLabelText("Y axis Anchor ticks at")).toBeDisabled();
    expect(screen.getByLabelText("Y axis From")).toBeEnabled();
    expect(screen.getByLabelText("Y axis Label prefix")).toBeEnabled();
  });

  it("a group axis greys the numeric fields with the reason and keeps its title", async () => {
    await mounted();
    fireEvent.doubleClick(host(), { clientX: 300, clientY: 390 });
    await screen.findByRole("dialog");
    expect(screen.getByLabelText("X axis From")).toBeDisabled();
    expect(screen.getByLabelText("X axis From").getAttribute("title")).toMatch(/names, not numbers/);
    expect(screen.getByLabelText("X axis title")).toBeEnabled();
  });

  it("the wire fixture's fields reach the painter and the request as the fixture's own object", async () => {
    await mounted();
    act(() => useApp.setState(FIX.fields as never));
    await waitFor(() => expect(lastDraw()?.axes).toEqual(FIX.view));
    await act(async () => { await activeStatExporter({ polarMode: false, statMode: true })!("svg"); });
    expect(vi.mocked(exportStatplotFigure).mock.calls[0][0]).toMatchObject({ stat_axes: FIX.view });
  });

  it("the typed titles reach the painter, and a half-open range keeps the other end automatic", async () => {
    await mounted();
    act(() => useApp.setState({ xAxisLabel: "Sample", yAxisLabel: "Signal", yLim: [null, 9] } as never));
    await waitFor(() => expect(lastDraw()?.axes?.y.title).toBe("Signal"));
    expect(lastDraw()?.axes?.x.title).toBe("Sample");
    expect(lastDraw()?.axes?.y.lim).toEqual([null, 9]);
  });
});
