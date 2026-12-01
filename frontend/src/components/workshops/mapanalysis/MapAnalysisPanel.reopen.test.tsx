// "Open in Map analysis": a saved ROI-volume result reopens on its RECORDED polygon (the working polygon, exactly its
// vertices) and its recorded settings, through the real panel and store; and is refused, with the reason and with the
// polygon left undrawn, when the map axes, channels or grid changed since. The polygon and expected numbers are
// tests/fixtures/wire/map_polygon_volume.json (its pixel volume comes from numpy in tests/test_map_polygon_volume_wire.py);
// the mocked route below recomputes the volume from the request it receives, so the number shown can only match when the
// request carries exactly the recorded polygon.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import wire from "../../../../../tests/fixtures/wire/map_polygon_volume.json";
import { openCommittedResultInTool } from "../../../store/toolReopenOpen";
import { useToolReopen } from "../../../store/toolReopen";
import { useApp } from "../../../store/useApp";
import type { DataStruct } from "../../../lib/types";
import MapAnalysisPanel from "./MapAnalysisPanel";

const { peaksMock, volumeMock } = vi.hoisted(() => ({ peaksMock: vi.fn(), volumeMock: vi.fn() }));
vi.mock("../../../lib/api/mapAnalysis", () => ({ mapPeaks: peaksMock, mapVolume: volumeMock }));

const POLY = wire.region.points as [number, number][];
const grid = (): DataStruct => structuredClone(wire.dataset) as unknown as DataStruct;

/** Independent even-odd point-in-polygon sum over the grid cells (pixel rule, cells of the grid spacing). */
function expectedVolume(req: { dataset: DataStruct; region: { points: [number, number][] } }): { volume: number; n: number } {
  const xs = [...new Set(req.dataset.values.map((r) => r[0]!))].sort((a, b) => a - b);
  const ys = [...new Set(req.dataset.values.map((r) => r[1]!))].sort((a, b) => a - b);
  const area = (xs[1]! - xs[0]!) * (ys[1]! - ys[0]!);
  const inside = (x: number, y: number): boolean => {
    let c = false;
    const p = req.region.points;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i]!, [xj, yj] = p[j]!;
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  let volume = 0, n = 0;
  for (const r of req.dataset.values) if (inside(r[0]!, r[1]!)) { volume += r[2]! * area; n++; }
  return { volume, n };
}
const table = (volume: number, n: number): DataStruct => ({
  time: [1], values: [[volume, n]], labels: ["Volume", "Area"], units: ["", ""],
  metadata: { map_volume: { volume, area: n, n_cells: n, n_nan: 0, mean: volume / n } },
});

const results = () => useApp.getState().analysisResults.filter((r) => r.producer.id === "map-analysis");

async function runPolygonVolume(): Promise<string> {
  render(<MapAnalysisPanel />);
  act(() => useApp.getState().setMapPolygon({ space: "map", axes: ["Field", "Temp"], points: POLY.map(([x, y]) => [x, y]) }));
  fireEvent.change(screen.getByLabelText("Analysis kind"), { target: { value: "volume" } });
  fireEvent.click(screen.getByRole("button", { name: /polygon drawn on the map/ }));
  fireEvent.click(screen.getByRole("button", { name: /Apply/ }));
  await waitFor(() => expect(results()).toHaveLength(1));
  return results()[0]!.id;
}

beforeEach(() => {
  vi.clearAllMocks();
  useToolReopen.setState({ sessions: {} });
  volumeMock.mockImplementation(async (req) => { const e = expectedVolume(req); return table(e.volume, e.n); });
  useApp.setState({
    datasets: [{ id: "ft", name: "field_temp.csv", data: grid() }], activeId: "ft", status: "", mapRoi: null, mapRuler: null, mapPolygon: null,
    analysisResults: [], stageTab: "plot",
  });
});

describe("Open in Map analysis, on a recorded polygon", () => {
  it("restores exactly the recorded polygon as the working polygon and re-runs to the same numbers (independent volume)", async () => {
    const id = await runPolygonVolume();
    const first = volumeMock.mock.calls[0]![0];
    expect(first.region).toEqual(wire.region);
    expect(expectedVolume(first).volume).toBeCloseTo(wire.expected.pixel_volume, 9);
    expect(expectedVolume(first).n).toBe(wire.expected.n_cells);
    // The user draws something else: the working shape is theirs until the reopen.
    act(() => useApp.getState().setMapPolygon({ space: "map", axes: ["Field", "Temp"], points: [[0, 0], [1, 0], [1, 1]] }));
    let ok = false;
    act(() => { ok = openCommittedResultInTool(id); });
    expect(ok).toBe(true);
    expect(useApp.getState().mapPolygon).toEqual({ space: "map", axes: ["Field", "Temp"], points: POLY });
    expect(useApp.getState().stageTab).toBe("map");
    expect(await screen.findByLabelText("Volume region")).toHaveTextContent("polygon of 4 vertices");
    expect(screen.getByLabelText("Analysis kind")).toHaveValue("volume");
    fireEvent.click(screen.getByRole("button", { name: /Apply/ }));
    expect(await screen.findByText(`Volume ${wire.expected.pixel_volume}`)).toBeInTheDocument();
    expect(volumeMock).toHaveBeenCalledTimes(2);
    const again = volumeMock.mock.calls[1]![0];
    expect(again.region).toEqual(wire.region);
    expect(again).toMatchObject({ rule: "pixel", x_col: 0, y_col: 1, z_col: 2, on_nan: "refuse", border: 2 });
    expect(await screen.findByText(`Volume ${wire.expected.pixel_volume}`)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`over ${wire.expected.n_cells} cells`))).toBeInTheDocument();
  });

  it("refuses with the reason, and draws nothing, when the map channel names changed", async () => {
    const id = await runPolygonVolume();
    act(() => useApp.getState().setMapPolygon(null));
    const d = grid();
    d.labels = ["Field", "Temp", "Counts"];
    useApp.setState({ datasets: [{ id: "ft", name: "field_temp.csv", data: d }] });
    act(() => { openCommittedResultInTool(id); });
    expect(useApp.getState().mapPolygon).toBeNull();
    expect(useApp.getState().status).toMatch(/“Signal” is no longer at its place.*polygon is not applied/);
    expect(useToolReopen.getState().sessions["map-analysis"]?.seed).toBeNull();
    expect(screen.queryByLabelText("Volume region")).toBeNull();
  });

  it("refuses when the grid changed (same names, different nodes)", async () => {
    const id = await runPolygonVolume();
    act(() => useApp.getState().setMapPolygon(null));
    const d = grid();
    d.values = d.values.map((r) => [r[0]! * 1.1, r[1]!, r[2]!]);
    d.time = d.time.map((t) => t * 1.1);
    useApp.setState({ datasets: [{ id: "ft", name: "field_temp.csv", data: d }] });
    act(() => { openCommittedResultInTool(id); });
    expect(useApp.getState().mapPolygon).toBeNull();
    expect(useApp.getState().status).toMatch(/different grid/);
    expect(useToolReopen.getState().sessions["map-analysis"]?.replaceBlocked).toMatch(/different grid/);
  });

  it("restores a peaks result settings and leaves the working polygon alone", async () => {
    peaksMock.mockResolvedValue({ time: [1], values: [[1.5]], labels: ["Qx centre"], units: [""], metadata: { map_peaks: { n_found: 1, peaks: [] } } });
    const rsm: DataStruct = {
      time: [0, 1, 0, 1], values: [[0, 0, 1], [1, 0, 2], [0, 1, 3], [1, 1, 4]], labels: ["Qx", "Qz", "Intensity"], units: ["", "", ""],
      metadata: { is2D: true, map_shape: [2, 2], map_grid: "native" },
    };
    useApp.setState({ datasets: [{ id: "ft", name: "rsm.xrdml", data: rsm }] });
    render(<MapAnalysisPanel />);
    fireEvent.change(screen.getByLabelText("Peak model"), { target: { value: "lorentzian" } });
    fireEvent.change(screen.getByLabelText("Threshold"), { target: { value: "0.2" } });
    fireEvent.click(screen.getByRole("button", { name: /Apply/ }));
    await waitFor(() => expect(results()).toHaveLength(1));
    act(() => { openCommittedResultInTool(results()[0]!.id); });
    await waitFor(() => expect(screen.getByLabelText("Peak model")).toHaveValue("lorentzian"));
    expect(screen.getByLabelText("Threshold")).toHaveValue("0.2");
    expect(useApp.getState().mapPolygon).toBeNull();
  });

  it("a result whose columns were left to the backend default records no map, so it opens without settings", async () => {
    render(<MapAnalysisPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Apply/ }));
    await waitFor(() => expect(results()).toHaveLength(1));
    act(() => { openCommittedResultInTool(results()[0]!.id); });
    expect(useToolReopen.getState().sessions["map-analysis"]?.seed).toBeNull();
    expect(useApp.getState().status).toMatch(/recorded settings are incomplete/);
  });
});
