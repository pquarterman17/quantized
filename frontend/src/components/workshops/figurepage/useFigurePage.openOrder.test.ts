// Which panel is (a), and can a click land on a slot another click has just filled? The page opens with the plot in front as
// panel 1 (filled synchronously when the window mounts, not by a later effect, so no click can come before it), so the order
// follows the focus at open and nothing else. Two clicks that land before a re-render must still take two slots: the second
// used to judge the page from the render the first had also seen, and overwrote it.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFigureDocument } from "../../../lib/figureDocument";
import type { PanelSource } from "../../../lib/figurepageActions";
import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useFigurePage } from "./useFigurePage";

vi.mock("../../../lib/api", () => ({
  exportFigurePage: vi.fn().mockResolvedValue(undefined),
  renderFigurePageBlob: vi.fn().mockResolvedValue(new Blob(["png"], { type: "image/png" })),
  fetchBookData: vi.fn(),
}));
vi.mock("../../../lib/clipboard", () => ({ clipboardImageSupported: vi.fn(() => true), clipboardSvgSupported: vi.fn(() => true) }));
vi.mock("../../../lib/officeClipboard", () => ({ copyOfficeGraphicFormats: vi.fn().mockResolvedValue([]) }));

const DATA: DataStruct = { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["A"], units: ["u"], metadata: {} };

function win(id: string, title: string): PlotWindow {
  const view = defaultPlotView();
  return {
    id, kind: "plot", title, datasetId: "d1", geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 0, winState: "normal",
    view, bg: "theme", linkGroup: null, pinned: false, document: createFigureDocument({ id: `figure-${id}`, name: title, datasetId: "d1", view }),
  };
}
const src = (id: string, name: string): PanelSource => ({ kind: "window", id, name });
const names = (slots: { source: PanelSource | null }[]) => slots.map((s) => s.source?.name ?? null);

beforeEach(() => {
  useApp.setState({
    datasets: [{ id: "d1", name: "scan.dat", data: DATA }],
    activeId: "d1",
    focusedWindowId: "w1",
    plotWindows: [win("w1", "Loop A"), win("w2", "Loop B"), win("w3", "Loop C")],
    figureDocs: [],
    editableFigures: [],
    pageDocSeed: null,
    pageSession: null,
    status: "",
  });
});

describe("which panel is (a) at open", () => {
  it("is the plot in front, every time, with the panel filled before the first render returns", () => {
    for (let run = 0; run < 5; run += 1) {
      const { result, unmount } = renderHook(() => useFigurePage());
      expect(names(result.current.slots)).toEqual(["Loop A", null]); // filled at once: nothing to click before it
      unmount();
    }
    useApp.setState({ focusedWindowId: "w2" });
    const { result } = renderHook(() => useFigurePage());
    expect(names(result.current.slots)).toEqual(["Loop B", null]); // follows the focus, not the window order
  });
});

describe("two clicks before a re-render", () => {
  it("fill two slots in click order instead of the second overwriting the first", () => {
    const { result } = renderHook(() => useFigurePage());
    act(() => {
      result.current.assignToNext(src("w2", "Loop B")); // both calls are made from the SAME render
      result.current.assignToNext(src("w3", "Loop C"));
    });
    expect(names(result.current.slots)).toEqual(["Loop A", "Loop B", "Loop C"]);
  });

  it("two clicks on the same source still leave it once, in the slot it took first", () => {
    const { result } = renderHook(() => useFigurePage());
    act(() => {
      result.current.assignToNext(src("w2", "Loop B"));
      result.current.assignToNext(src("w2", "Loop B"));
    });
    expect(names(result.current.slots)).toEqual(["Loop A", "Loop B"]);
  });
});
