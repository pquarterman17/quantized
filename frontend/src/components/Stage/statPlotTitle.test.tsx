// Acceptance pass 22, U1: the plot title and its font never reached a flat Stat figure. The screen draws it above the plot
// in `titleFont`, and the request of every flat kind (box, bar, histogram, violin) carries it as `title`
// (`tests/fixtures/wire/stat_plot_title.json`; Python half `tests/test_stat_plot_title.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsHistogram } from "../../lib/api";
import { exportCategoricalFigure, exportStatplotFigure } from "../../lib/api/figures";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import StatStagePlot from "./StatStagePlot";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsHistogram: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportStatplotFigure: vi.fn(), exportCategoricalFigure: vi.fn(),
}));
vi.mock("./statRender", async (importOriginal) => ({ ...(await importOriginal<typeof import("./statRender")>()), draw: () => undefined }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_plot_title.json"), "utf-8")) as {
  plotTitle: string; titleFont: { size: number; bold: boolean; italic: boolean }; title_wire: string;
};
const rows = Array.from({ length: 12 }, (_, i) => [i % 2, 1 + i * 0.6 + (i % 3), 2 + i]);
const DS: Dataset = {
  id: "pt", name: "flat.csv",
  data: { time: rows.map((_, i) => i), values: rows, labels: ["grp", "v", "w"], units: ["", "", ""], metadata: {}, cat_levels: { 0: ["A", "B"] } } as DataStruct,
};
const Y_KEYS = [1];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(exportCategoricalFigure).mockResolvedValue(undefined);
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [DS], activeId: "pt", statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId,
    history: [], future: [], plotTitle: FIX.plotTitle, titleFont: FIX.titleFont,
  } as never);
});

describe("the screen", () => {
  const box = { mode: "box" as const, boxes: [], valueLabel: "v", groupLabel: "g" };
  it("draws the plot title above a flat plot in the title font, and nothing without one", () => {
    render(<StatStagePlot draw={box} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} title={FIX.plotTitle} titleFont={FIX.titleFont} />);
    const el = screen.getByTestId("stat-plot-title");
    expect(el).toHaveTextContent(FIX.plotTitle);
    expect(el.style.fontSize).toBe("22px");
    expect(el.style.fontWeight).toBe("700");
    expect(el.style.fontStyle).toBe("italic");
  });
  it("starts the plot under all the lines of a title that wraps or holds a break", () => {
    const laid = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(66);
    const high = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
    render(<StatStagePlot draw={box} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} top={10} title={"One\ntwo"} />);
    const el = screen.getByTestId("stat-plot-title");
    expect(el.style.height).toBe("70px");
    expect((el.firstElementChild as HTMLElement).style.whiteSpace).toBe("pre-line");
    expect((el.nextElementSibling as HTMLElement).style.top).toBe("80px");
    laid.mockRestore();
    high.mockRestore();
  });
  it("follows the title font after a title that was too large to fit", () => {
    const laid = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return 6 * (parseFloat(this.style.fontSize) || 14) * 1.25; });
    const high = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
    const at = (size: number) => <StatStagePlot draw={box} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} title="A long title" titleFont={{ size }} />;
    const { rerender } = render(at(40));
    const el = screen.getByTestId("stat-plot-title"), text = el.firstElementChild as HTMLElement;
    expect(parseFloat(text.style.fontSize)).toBeLessThan(40);
    rerender(at(10));
    expect(text.style.fontSize).toBe("10px");
    expect(parseFloat(el.style.height)).toBeLessThan(90);
    laid.mockRestore();
    high.mockRestore();
  });
  it("draws none for an empty title", () => {
    render(<StatStagePlot draw={box} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} title="" />);
    expect(screen.queryByTestId("stat-plot-title")).toBeNull();
  });
});

function stage() {
  return renderHook(() => useStatStage({ active: useActiveDataset(), yKeys: Y_KEYS, xKey: null, seriesOrder: null, seed: null, onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks }));
}

describe("the request of every flat kind carries the title and its font", () => {
  // Violin shares the box request path; the Python half covers it.
  for (const mode of ["box", "histogram", "bar"] as const) {
    it(mode, async () => {
      vi.mocked(statsHistogram).mockResolvedValue({ edges: [0, 2, 4, 6], counts: [3, 5, 2], density: false, centers: [1, 3, 5] } as never);
      const hook = stage();
      act(() => { hook.result.current.setMode(mode); hook.result.current.setValueCol(1); if (mode !== "histogram") hook.result.current.setGroupCol(0); });
      await waitFor(() => expect(hook.result.current.draw?.mode).toBe(mode));
      await act(async () => { await hook.result.current.exportFigure("svg"); });
      const spec = mode === "bar" ? vi.mocked(exportCategoricalFigure).mock.calls.at(-1)![0] : vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
      expect(spec.title).toBe(FIX.title_wire);
      expect(spec.text_fonts?.title).toEqual(expect.objectContaining({ bold: true, italic: true }));
    });
  }
  it("carries no title when the plot has none", async () => {
    useApp.setState({ plotTitle: "" } as never);
    const hook = stage();
    act(() => { hook.result.current.setMode("box"); hook.result.current.setGroupCol(0); });
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("box"));
    await act(async () => { await hook.result.current.exportFigure("svg"); });
    expect(vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0].title).toBeUndefined();
  });
});
