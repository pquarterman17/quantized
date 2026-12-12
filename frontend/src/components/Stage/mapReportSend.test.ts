// "Add to report" for a map (audit 2.4): one block, with the window / dataset identity, the revision at send
// time and the rendering settings; one undo step; kept through a .dwk save and reopen; refused (nothing added)
// when the map changed, closed or was rebound while the dialog was open.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MapPayload } from "../../lib/mapdataFetch";
import { NEW_REPORT } from "../../lib/sendFigureToReport";
import type { ReportFigureBlock } from "../../lib/report";
import { parseWorkspace, serializeWorkspace } from "../../lib/workspace";
import { useApp } from "../../store/useApp";
import { mapRevision, sendMapToReport } from "./mapReportSend";
import type { RunMapExportArgs } from "./mapFigureExport";

const { ask, render } = vi.hoisted(() => ({ ask: vi.fn(), render: vi.fn() }));
vi.mock("../../store/paramDialog", () => ({ askParams: ask }));
vi.mock("../../lib/api/mapFigure", () => ({ renderMapFigure: render, exportMapFigure: vi.fn() }));

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const payload = (): MapPayload => ({
  xAxis: [-0.2, 0, 0.2], yAxis: [4.8, 5, 5.2],
  zGrid: [[1, 10, 100], [2, 20, 200], [3, 30, 300]],
  xLabel: "Qx", xUnit: "Å⁻¹", yLabel: "Qz", yUnit: "Å⁻¹", zLabel: "Intensity", zUnit: "cps", zMin: 1, zMax: 300,
});
const data = { time: [0, 1, 2], values: [[-0.2, 4.8, 1], [0, 5, 10], [0.2, 5.2, 100]], labels: ["Qx", "Qz", "I"], units: ["Å⁻¹", "Å⁻¹", "cps"], metadata: { is2D: true } };
const args = (over: Partial<RunMapExportArgs["view"]> = {}): RunMapExportArgs => ({
  canvas: null, payload: payload(), stem: "rsm",
  setStatus: vi.fn(),
  view: { cmap: "viridis", logZ: false, colorLimits: [5, 250], contour: { on: false, levelCount: 10, scale: "linear" }, source: { data, keys: [0, 1, 2] }, marks: { slices: [], annotations: [], space: null }, ...over },
});
const TARGET = { windowId: "map-1", datasetId: "d1" };
const s = () => useApp.getState;
const PLOT_VIEW = useApp.getState().plotWindows[0].view;

function blocks(): ReportFigureBlock[] {
  return useApp.getState().reports.flatMap((r) => r.report.sections.flatMap((x) => x.blocks)).filter((b): b is ReportFigureBlock => b.type === "figure");
}

beforeEach(() => {
  vi.clearAllMocks();
  render.mockResolvedValue(new Blob([PNG], { type: "image/png" }));
  ask.mockResolvedValue({ target: NEW_REPORT, newReportName: "RSM report", caption: "", style: "default" });
  useApp.setState({
    datasets: [{ id: "d1", name: "rsm.xrdml", data }], activeId: "d1", reports: [], history: [], future: [],
    plotWindows: [{ id: "map-1", kind: "map", title: "RSM 004", datasetId: "d1", geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 1, winState: "normal", view: PLOT_VIEW, bg: "theme", linkGroup: null, pinned: false }],
  } as never);
});

describe("sendMapToReport", () => {
  it("adds exactly one labelled snapshot block recording identity, revision and settings", async () => {
    const a = args();
    expect(await sendMapToReport(s(), () => a, TARGET)).toBe(true);
    const [block, ...rest] = blocks();
    expect(rest).toHaveLength(0);
    expect(block.image?.mime).toBe("image/png");
    expect(atob(block.image!.data).charCodeAt(1)).toBe(80);
    expect(block.caption).toMatch(/^Snapshot of RSM 004 at \d{4}-\d\d-\d\d \d\d:\d\d$/);
    expect(block.source).toMatchObject({ kind: "map", id: "map-1", datasetId: "d1", mode: "snapshot", revision: mapRevision(TARGET, a) });
    const settings = block.source!.settings as Record<string, unknown>;
    expect(settings).toMatchObject({
      fmt: "png", dpi: 300, colormap: "viridis", logZ: false, colorLimits: [5, 250], zLimits: [5, 250], colorbar: true, aspect: "equal",
      extent: { x: [-0.2, 0.2], y: [4.8, 5.2] }, axes: { x: "Qx (Å⁻¹)", y: "Qz (Å⁻¹)", z: "Intensity (cps)" }, channels: ["Qx", "Qz", "I"],
    });
    const posted = render.mock.calls[0][0];
    expect(posted).toMatchObject({ fmt: "png", dpi: 300, z_limits: [5, 250], equal_aspect: true, x_label: "Qx (Å⁻¹)", z_label: "Intensity (cps)" });
    expect(useApp.getState().reports[0].report.source_refs).toEqual(expect.arrayContaining([{ kind: "dataset", id: "d1", name: "rsm" }]));
  });

  it("is one undo step, and survives a .dwk save and reopen", async () => {
    await sendMapToReport(s(), () => args(), TARGET);
    const saved = useApp.getState().reports;
    const reopened = parseWorkspace(serializeWorkspace({ datasets: [], reports: saved })).reports;
    const block = reopened[0].report.sections[0].blocks[0] as ReportFigureBlock;
    expect(block.source).toEqual(blocks()[0].source);
    expect(block.image?.data).toBe(blocks()[0].image?.data);
    useApp.getState().undo();
    expect(useApp.getState().reports).toHaveLength(0);
  });

  it("refuses, adding nothing, when the map changed while the dialog was open", async () => {
    let current = args();
    ask.mockImplementationOnce(async () => { current = args({ colorLimits: [0, 100] }); return { target: NEW_REPORT, newReportName: "R", caption: "", style: "default" }; });
    expect(await sendMapToReport(s(), () => current, TARGET)).toBe(false);
    expect(blocks()).toHaveLength(0);
    expect(render).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/changed while the dialog was open/);
  });

  it("refuses when the window closed or was rebound, and when the map is not ready", async () => {
    ask.mockImplementationOnce(async () => { useApp.setState({ plotWindows: [] } as never); return { target: NEW_REPORT, newReportName: "R", caption: "", style: "default" }; });
    expect(await sendMapToReport(s(), () => args(), TARGET)).toBe(false);
    expect(useApp.getState().status).toMatch(/was closed/);
    expect(await sendMapToReport(s(), () => ({ ...args(), loading: true }), TARGET)).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(blocks()).toHaveLength(0);
  });

  it("a source edited while the picture renders is refused too", async () => {
    let current = args();
    render.mockImplementationOnce(async () => { current = args({ logZ: true }); return new Blob([PNG]); });
    expect(await sendMapToReport(s(), () => current, TARGET)).toBe(false);
    expect(blocks()).toHaveLength(0);
    expect(useApp.getState().status).toMatch(/while it was rendering/);
  });

  it("a custom caption still says it is a snapshot", async () => {
    ask.mockResolvedValueOnce({ target: NEW_REPORT, newReportName: "R", caption: "Film peak", style: "default" });
    await sendMapToReport(s(), () => args(), TARGET);
    expect(blocks()[0].caption).toMatch(/^Film peak \(snapshot of RSM 004 at /);
  });
});
