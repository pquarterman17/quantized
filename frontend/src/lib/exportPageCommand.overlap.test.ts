import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { exportFigurePage } from "./api";
import { spatialComposition } from "./composition";
import { runExportSpatialPageCommand } from "./exportPageCommand";
import { defaultPageSetup } from "./pageGeometry";
import { useApp } from "../store/useApp";

vi.mock("./api", () => ({ exportFigurePage: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../components/overlays/ParamDialog", () => ({
  askParams: vi.fn().mockResolvedValue({ fmt: "pdf", dpi: 300 }),
}));
const toastSpy = vi.fn();
vi.mock("../store/toasts", () => ({ toast: (...args: unknown[]) => toastSpy(...args) }));

const panel = (row: number, col: number, left: number, top: number, width: number, height: number) => ({
  datasetId: "d1", xKey: null, yKeys: [0], xLim: [0, 1] as [number, number], yLim: [1, 2] as [number, number],
  xLog: false, yLog: false, row, col, pageRect: { left, top, width, height },
});

function load(panels: ReturnType<typeof panel>[]): void {
  useApp.setState({
    datasets: [{ id: "d1", name: "book", data: { time: [0, 1], values: [[1], [2]], labels: ["s"], units: [""], metadata: {} } }],
    activeId: "d1",
    composition: spatialComposition(panels),
    pageSetup: defaultPageSetup(),
  });
}

describe("Export page with overlapping layers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(askParams).mockResolvedValue({ fmt: "pdf", dpi: 300 });
  });

  it("refuses a layer standing partly over another, with its reason", async () => {
    load([panel(0, 0, 0.1, 0.1, 0.6, 0.6), panel(0, 0, 0.5, 0.5, 0.4, 0.4)]);
    await runExportSpatialPageCommand(useApp.getState);
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(askParams).not.toHaveBeenCalled();
    expect(toastSpy).toHaveBeenCalledWith(expect.stringContaining("a layer that overlaps another is not exported as a page yet; export the figure instead"), "danger");
  });

  it.each([
    ["a nested inset", [panel(0, 0, 0.1, 0.1, 0.6, 0.6), panel(0, 0, 0.4, 0.4, 0.2, 0.2)]],
    ["side-by-side panels", [panel(0, 0, 0.05, 0.1, 0.4, 0.8), panel(0, 1, 0.5, 0.1, 0.4, 0.8)]],
  ])("still exports %s", async (_n, panels) => {
    load(panels);
    await runExportSpatialPageCommand(useApp.getState);
    expect(exportFigurePage).toHaveBeenCalledTimes(1);
  });
});
