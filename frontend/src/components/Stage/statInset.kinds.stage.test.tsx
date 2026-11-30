// The Stat inset's window belongs to one plot kind (pass 23 C2) and the Stat toolbar carries the inset switch
// (pass 23 U1), both through the real stage: a drag on the Histogram's inset, then the Bar, then back.
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exportCategoricalFigure } from "../../lib/api/figures";
import { INSET_MODE } from "../../lib/plotToolbarDefs";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { plotRect } from "./statRender";
import StatStage from "./StatStage";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/figures", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportCategoricalFigure: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const rows = Array.from({ length: 24 }, (_, i) => [i % 4, 1 + i * 0.4 + (i % 3)]);
const DS: Dataset = {
  id: "k", name: "kinds.csv",
  data: { time: rows.map((_, i) => i), values: rows, labels: ["grp", "v"], units: ["", ""], metadata: {}, cat_levels: { 0: ["A", "B", "C", "D"] } } as DataStruct,
};
let spies: { mockRestore: () => void }[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportCategoricalFigure).mockResolvedValue(undefined);
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  spies = [
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800),
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(500),
  ];
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [DS], activeId: "k", statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId,
    history: [], future: [], insetMode: true, inset: null,
  } as never);
});
afterEach(() => spies.forEach((s) => s.mockRestore()));

/** Pick a plot kind and let the stage redraw it (the inset box remounts on the new kind's draw). */
async function pickKind(label: string) {
  fireEvent.click(await screen.findByText(label));
  await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
}

async function zoomInset(pointerId: number) {
  const area = await screen.findByTestId("stat-inset-area");
  const pr = plotRect(area.clientWidth - 16, area.clientHeight - 16);
  fireEvent.pointerDown(area, { button: 0, clientX: 8 + pr.x + pr.w * 0.3, clientY: 8 + pr.y + pr.h * 0.2, pointerId });
  fireEvent.pointerUp(area, { button: 0, clientX: 8 + pr.x + pr.w * 0.7, clientY: 8 + pr.y + pr.h * 0.6, pointerId });
}
/** The window the inset box is drawing: its saved one, else what its own header says. */
const saved = () => useApp.getState().inset;

describe("an inset window belongs to the Stat kind it was zoomed on", () => {
  it("a Box window dragged, then the Bar: the Bar opens on its own window, and the Box's zoom does not ride along", async () => {
    render(<StatStage />);
    await pickKind("Box");
    await zoomInset(5);
    const hist = saved()!;
    expect(hist.stat).toBe("box");
    expect(hist.yZoom).toBe(true);

    await pickKind("Bar");
    await screen.findByTestId("stat-inset-box");
    // The Bar shows its seed, not the Box's value window: a toggle on the inset writes the Bar's own window, tagged.
    fireEvent.click(screen.getByRole("button", { name: "Connector lines" }));
    const bar = saved()!;
    expect(bar.stat).toBe("bar");
    expect(bar.yZoom).toBe(false); // the Box's zoom did not ride along
    expect(bar.y).not.toEqual(hist.y);
    expect(bar.x[0]).toBeLessThan(0); // a bar plot's x domain starts at -0.5: the whole run of categories
    expect(bar.lines).toBe(!hist.lines);
  });

  it("the export of the Bar carries the Bar's window, never the Box's", async () => {
    useApp.setState({ inset: { x: [0.5, 2.5], y: [4, 16], yZoom: true, at: [0.5, 0.1, 0.4, 0.4], lines: true, stat: "box" } } as never);
    const hook = renderHook(() => useStatStage({
      active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
      onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks, yBreaks: null,
    }));
    act(() => { hook.result.current.setMode("bar"); hook.result.current.setValueCol(1); hook.result.current.setGroupCol(0); });
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("bar"));
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    const wire = vi.mocked(exportCategoricalFigure).mock.calls.at(-1)![0].inset!;
    expect(wire.x).toEqual(wire.domain.x); // the Bar's own seed: its whole run of categories
    expect(wire.y).not.toEqual([4, 16]);
    expect(wire.y[0]).toBeGreaterThanOrEqual(wire.domain.y[0]);
    expect(wire.y[1]).toBeLessThanOrEqual(wire.domain.y[1]);
  });
});

describe("the Stat toolbar's inset switch", () => {
  it("is the flat plot's own entry and toggles the same flag as the palette command", async () => {
    useApp.setState({ insetMode: false } as never);
    render(<StatStage />);
    fireEvent.click(await screen.findByText("Box"));
    const btn = await screen.findByRole("button", { name: INSET_MODE.name });
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByTestId("stat-inset-box")).toBeNull();
    fireEvent.click(btn);
    expect(useApp.getState().insetMode).toBe(true);
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(await screen.findByTestId("stat-inset-box")).toBeTruthy();
    fireEvent.click(btn);
    expect(useApp.getState().insetMode).toBe(false);
  });

  it("states why a plot that takes none draws none", async () => {
    render(<StatStage />);
    fireEvent.click(await screen.findByText("Strip"));
    const btn = await screen.findByRole("button", { name: INSET_MODE.name });
    expect(btn.getAttribute("data-tip-desc")).toMatch(/inset is available on box, violin, histogram and bar/i);
  });
});
