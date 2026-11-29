// A fit template carries a ROW range (template version 2) and replays it as rows: saved from the
// panel's Rows mode, applied through the preset bar, replayed as a Pipeline step, refused on a sheet
// that does not have those rows. A version-1 template (no row range) still loads.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { listFitModels } from "../../../lib/api/curvefit";
import { fitTemplateOf, sanitizeFitTemplate, toFitTemplate } from "../../../lib/fitTemplates";
import { loadTemplates, saveTemplate } from "../../../lib/template";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { executeSteps } from "../pipeline/executeSteps";
import CurveFitPanel from "./CurveFitPanel";
import { createCurveFitAdapter } from "./presetAdapter";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
  fetchBookData: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(async () => ({ p0: [1, 0] })),
  listFitModels: vi.fn(),
}));

const sheet = (rows: number): Dataset => ({
  id: "d1", name: "run.csv",
  data: { time: Array.from({ length: rows }, (_, i) => i), values: Array.from({ length: rows }, (_, i) => [2 * i + 1]), labels: ["y"], units: [""], metadata: {} },
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] }],
  });
  vi.mocked(fitModel).mockImplementation((async (req: { x: number[] }) => ({ params: [2, 1], errors: [0, 0], R2: 1, nPoints: req.x.length, yFit: req.x })) as never);
  useAnalysisSelection.getState().clear();
  useApp.setState({
    datasets: [sheet(12)], activeId: "d1", selectedIds: [], xKey: null, yKeys: [0], seriesOrder: null, errKeys: {},
    fitOverlay: null, curveFitOpen: true, xLim: null, plotTool: "pointer", regionPicked: null, selection: null, status: "",
  });
});

const press = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));
const barStatus = () => within(screen.getByRole("region", { name: "Curve Fit presets" })).getByRole("status").textContent ?? "";
const header = () => screen.getByTestId("cf-fit-range");
const xs = () => vi.mocked(fitModel).mock.calls.map(([req]) => (req as unknown as { x: number[] }).x);

async function saveRowsPreset(): Promise<void> {
  render(<CurveFitPanel />);
  await screen.findAllByRole("option", { name: "Linear" });
  fireEvent.click(header());
  press("Rows");
  fireEvent.change(screen.getByLabelText("Row from"), { target: { value: "4" } });
  fireEvent.change(screen.getByLabelText("Row to"), { target: { value: "8" } });
  await screen.findByRole("region", { name: "Curve Fit presets" });
  press("Save as…");
  fireEvent.change(screen.getByLabelText("Preset name"), { target: { value: "rows" } });
  press("Save");
  await waitFor(() => expect(barStatus()).toBe("Saved preset 'rows'"));
}

describe("a template carries a row range", () => {
  it("saving in Rows mode stores a version-2 template with the rows, and applying replays them as rows", async () => {
    await saveRowsPreset();
    const stored = fitTemplateOf(loadTemplates()[0]!)!;
    expect(stored).toMatchObject({ version: 2, rowRange: { from: 3, to: 7 } });
    expect(stored.range).toBeUndefined();

    press("Whole data");
    expect(header()).toHaveTextContent("all data");
    fireEvent.change(screen.getByRole("combobox", { name: "Preset" }), { target: { value: "rows" } });
    press("Apply");
    await waitFor(() => expect(header()).toHaveTextContent("Fit range: rows 4 – 8"));
    await act(async () => { press("Fit"); });
    expect(xs().at(-1)).toEqual([3, 4, 5, 6, 7]);
  });

  it("an Apply on a sheet without those rows is refused, naming the rows, and changes nothing", async () => {
    await saveRowsPreset();
    press("Whole data");
    act(() => useApp.setState({ datasets: [sheet(6)] }));
    fireEvent.change(screen.getByRole("combobox", { name: "Preset" }), { target: { value: "rows" } });
    press("Apply");
    await waitFor(() => expect(barStatus()).toMatch(/rows 4 – 8 do not fit this worksheet: .*beyond the worksheet's 6 rows/));
    expect(header()).toHaveTextContent("all data");
  });

  it("a Pipeline step replays the rows as rows, and refuses on a sheet that lacks them", async () => {
    const template = toFitTemplate("rows", { version: 2, model: "Linear", weight: "none", rows: [], rowRange: { from: 3, to: 7 } });
    const step = template.steps[0]!;
    await executeSteps([step], "d1");
    expect(xs()).toEqual([[3, 4, 5, 6, 7]]);
    vi.mocked(fitModel).mockClear();
    act(() => useApp.setState({ datasets: [sheet(6)] }));
    const { log } = await executeSteps([step], "d1");
    expect(log[step.id]!.status).toBe("failed");
    expect(log[step.id]!.note).toMatch(/beyond the worksheet's 6 rows/);
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled();
  });
});

describe("version compatibility", () => {
  it("a version-1 template (no row range) still loads, as schema-2 settings with no row range", () => {
    saveTemplate(toFitTemplate("legacy", { version: 1, model: "Linear", weight: "none", rows: [], range: { lo: 1, hi: 4 } }));
    const adapter = createCurveFitAdapter({ current: { version: 1, model: "Linear", weight: "none", rows: [] }, apply: () => ({ ok: true, skipped: [] }) });
    expect(adapter.backend!.list().entries[0]).toMatchObject({ state: "ok", settings: { range: { lo: 1, hi: 4 }, rowRange: null } });
  });

  it("a row range is version 2 only, and never beside an X range", () => {
    const base = { model: "Linear", weight: "none", rows: [] };
    expect(sanitizeFitTemplate({ version: 1, ...base, rowRange: { from: 1, to: 2 } })).toBeNull();
    expect(sanitizeFitTemplate({ version: 2, ...base, rowRange: { from: 3, to: 2 } })).toBeNull();
    expect(sanitizeFitTemplate({ version: 2, ...base, range: { lo: 0, hi: 1 }, rowRange: { from: 1, to: 2 } })).toBeNull();
    expect(sanitizeFitTemplate({ version: 2, ...base, rowRange: { from: 1, to: 2 } })).toMatchObject({ version: 2, rowRange: { from: 1, to: 2 } });
    expect(sanitizeFitTemplate({ version: 3, ...base })).toBeNull(); // a newer build's: not this one's to read
  });
});
