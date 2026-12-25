// The SIMS Region tab over a subset range (range-domain, owner decisions 2026-11-29). Through the
// window's own controls; the profile the region request carries is compared with the subset in the
// shared fixture, where tests/test_range_domain_numpy.py pins numpy's trapezoid / peak / mean on
// exactly those rows.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import fixture from "../../../../../tests/fixtures/wire/range_domain.json";
import type { SimsRegionRequest } from "../../../lib/api/sims";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useSimsDialog } from "../../../store/simsDialog";
import { useApp } from "../../../store/useApp";
import SimsPanel from "./SimsPanel";

vi.mock("../../../store/toasts", () => ({ toast: vi.fn() }));
vi.mock("../../../lib/api/sims", () => ({ processSims: vi.fn(), compareSims: vi.fn(), measureSimsRegion: vi.fn() }));
vi.mock("../../../lib/api/report", () => ({ reportEmit: vi.fn() }));
vi.mock("../../../lib/download", () => ({ saveBlob: vi.fn() }));
const { measureSimsRegion } = await import("../../../lib/api/sims");

const S = fixture.sims;
const header = () => screen.getByTestId("sims-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const sent = () => vi.mocked(measureSimsRegion).mock.calls.at(-1)![0] as SimsRegionRequest;
const depths = (from: number, to: number) => S.depth.slice(from, to + 1);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(measureSimsRegion).mockResolvedValue({
    region: S.region, x_name: "Depth", x_unit: "nm", rows_in_region: 1, method: {}, species: [], warnings: [], csv: "",
  } as never);
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useApp.setState({
    datasets: [{ id: "s1", name: "implant.csv", data: { time: S.depth, values: S.conc.map((v) => [v]), labels: ["B"], units: [""], metadata: { x_column_name: "Depth", x_column_unit: "nm" } } }],
    folders: [], activeId: "s1", selectedIds: ["s1"], xKey: null, yKeys: null, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, reports: [],
  });
  useSimsDialog.setState({ seed: "s1", opened: 1 });
});

async function shown() {
  render(<SimsPanel />);
  fireEvent.click(screen.getByRole("radio", { name: "Region" }));
  await screen.findByTestId("sims-range");
  type("Region from", String(S.region[0]));
  type("Region to", String(S.region[1]));
  await waitFor(() => expect(vi.mocked(measureSimsRegion).mock.calls.at(-1)?.[0].lo).toBe(S.region[0]));
}

describe("SIMS Region over a chosen range", () => {
  it("measures the whole profile until a range is set, and says so", async () => {
    await shown();
    expect(sent().dataset.time).toEqual(S.depth);
    expect(header()).toHaveTextContent("SIMS range: all data");
  });

  it("a typed X (depth) range sends exactly the profile rows inside it", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "20");
    type("X to", "79");
    await waitFor(() => expect(sent().dataset.time).toEqual(depths(20, 79)));
    expect(sent().dataset.values).toEqual(S.conc.slice(20, 80).map((v) => [v]));
    expect(sent().dataset_name).toBe("implant.csv (range: X 20 – 79)");
  });

  it("a typed row range sends exactly those rows (the fixture's subset)", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", String(S.rowRange[0] + 1));
    type("Row to", String(S.rowRange[1] + 1));
    await waitFor(() => expect(sent().dataset.time).toEqual(depths(S.rowRange[0], S.rowRange[1])));
    // The region's own limits still apply inside the subset, which the backend measures (numpy-pinned there).
    expect([sent().lo, sent().hi]).toEqual(S.region);
    expect(S.subsetRows[0]).toBe(S.rowRange[0]);
  });

  it("a drag across the main plot fills the X boxes and is what is measured", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => {
      useApp.getState().setRegionPicked({ x: [79, 20] });
      useApp.getState().setPlotTool("zoom");
    });
    expect(screen.getByLabelText("X from")).toHaveValue(20);
    await waitFor(() => expect(sent().dataset.time).toEqual(depths(20, 79)));
  });

  it("refuses a range with too few samples, with the reason, and measures nothing", async () => {
    await shown();
    fireEvent.click(header());
    vi.mocked(measureSimsRegion).mockClear();
    type("X from", "20");
    type("X to", "20.5");
    await screen.findAllByText(/The SIMS range holds 1 point, fewer than the 2 the analysis needs/);
    expect(measureSimsRegion).not.toHaveBeenCalled();
  });

  it("an unfocused window keeps its range and result, and nothing reruns", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "20");
    type("X to", "79");
    await waitFor(() => expect(sent().dataset.time).toEqual(depths(20, 79)));
    const calls = vi.mocked(measureSimsRegion).mock.calls.length;
    act(() => { seedAnalysisSelection("curvefit", "tool-default"); });
    expect(header()).toHaveTextContent("SIMS range: X 20 – 79");
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(vi.mocked(measureSimsRegion).mock.calls.length).toBe(calls);
  });

  it("a drag is enabled while the graph's X is the depth axis, and off, with the reason, when it is a column", async () => {
    await shown();
    fireEvent.click(header());
    expect(screen.getByRole("button", { name: "Drag on plot" })).toBeEnabled();
    act(() => { useApp.setState({ xKey: 0 }); });
    expect(screen.getByRole("button", { name: "Drag on plot" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Drag on plot" })).toHaveAttribute("title", "the graph's X is B, this tool reads Depth");
  });
});
