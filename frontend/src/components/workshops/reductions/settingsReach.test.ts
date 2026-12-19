// Every setting of a Reductions FFT run must reach the request, the batch request, the recorded inputs and the preset.
// The settings object is built ONCE in each hook; this test iterates its keys, so a setting added later without being
// wired through (the refraction setting once reached only the live run) fails here by name.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import type { FftThicknessSettings, ReflectivityFftSettings } from "./reductionRequests";
import { fftThicknessBatchItem, reflectivityFftBatchItem } from "./reductionBatchItems";
import { presetFromPanel as fftPreset } from "./fftThicknessPresetAdapter";
import { presetFromPanel as reflPreset } from "./reflectivityFftPresetAdapter";
import { useFftThickness } from "./useFftThickness";
import { useReflectivityFft } from "./useReflectivityFft";

const { fftMock, reflMock } = vi.hoisted(() => ({ fftMock: vi.fn(), reflMock: vi.fn() }));
vi.mock("../../../lib/api/reductions", () => ({ fftThickness: fftMock, reflectivityFft: reflMock }));

const dataset: Dataset = {
  id: "src", name: "scan.dat",
  data: {
    time: [10, 20, 30, 40, 50], values: [[1], [2], [3], [4], [5]], labels: ["R"], units: [""],
    metadata: { x_column_name: "2-Theta", x_column_unit: "deg" },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  fftMock.mockResolvedValue({
    thickness_nm: 55.5, uncertainty_nm: null, wavelength_a: 1.789, two_theta_range: [20, 80],
    fft_magnitude: [0, 1, 2], thickness_axis: [0, 10, 20], n_points: 5,
  });
  reflMock.mockResolvedValue({
    thicknesses_nm: [30], amplitudes: [1], harmonic_labels: [""], q_range: [0, 1], preprocess: "logR",
    fft_magnitude: [0, 1], thickness_axis: [0, 10], is_neutron: false,
    superlattice: { detected: false, bilayer_period_nm: null, total_thickness_nm: null, n_repeats: null, sublayer_a_nm: null, sublayer_b_nm: null, suppressed_orders: [] },
  });
  useApp.setState({
    datasets: [dataset], activeId: "src", status: "", analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [],
    recalcMode: "manual", reductionsOpen: false,
  });
});

interface Observed { body: string; batch: string; recorded: string; preset: string }

/** What the two hooks share; every tool-specific setter is reached through `any` in the table of edits below. */
interface Handle {
  settings: object;
  compute: () => Promise<void>;
  toLibrary: () => void;
  error: string | null;
  columns: { index: number; label: string }[];
  col: number;
}

interface Tool {
  name: string;
  useIt: () => Handle;
  api: ReturnType<typeof vi.fn>;
  /** One edit per setting key: the keys of this table are compared with the keys of the hook's settings object. */
  changes: Record<string, (h: Setters) => void>;
  batch: (h: Handle) => Promise<unknown>;
  preset: (h: Handle) => object;
}

/** A hook's own setters, reached by name (the two hooks differ). */
type Setters = Record<string, (v?: unknown) => void>;

async function observe(tool: Tool, edit: ((h: Setters) => void) | null): Promise<Observed> {
  useApp.setState({ analysisResults: [] });
  tool.api.mockClear();
  const hook = renderHook(() => tool.useIt());
  const h = () => hook.result.current;
  if (edit) act(() => edit(h() as unknown as Setters));
  // the batch, from the settings object the hook exposes
  let batch = "";
  try { await tool.batch(h()); batch = JSON.stringify(tool.api.mock.calls.at(-1)?.[0] ?? null); } catch (e) { batch = `error:${(e as Error).message}`; }
  tool.api.mockClear();
  await act(async () => { await h().compute(); });
  const body = h().error ? `error:${h().error}` : JSON.stringify(tool.api.mock.calls.at(-1)?.[0] ?? null);
  const preset = JSON.stringify(tool.preset(h())); // before → Library: the new output worksheet becomes active and resets the panel
  let recorded = `error:${h().error}`;
  if (!h().error) {
    act(() => h().toLibrary());
    recorded = JSON.stringify(useApp.getState().analysisResults.at(-1)?.parameters?.["settings"] ?? null);
  }
  hook.unmount();
  return { body, batch, recorded, preset };
}

const tools: Tool[] = [
  {
    name: "Reflectivity FFT",
    useIt: useReflectivityFft as () => Handle,
    api: reflMock,
    changes: {
      isNeutron: (h) => h.setIsNeutron(true),
      wavelength: (h) => h.setWavelength(1.7889),
      xMin: (h) => h.setXMin(12),
      xMax: (h) => h.setXMax(48),
      windowFn: (h) => h.setWindowFn("blackman"),
      preprocess: (h) => h.setPreprocess("RQ4"),
      maxThicknessNm: (h) => h.setMaxThicknessNm(321),
      peakProminence: (h) => h.setPeakProminence(0.2),
      criticalQ: (h) => h.setCriticalQ(0.0201),
    },
    batch: (h) => reflectivityFftBatchItem(dataset, "R", h.settings as ReflectivityFftSettings, "deg"),
    preset: (h) => reflPreset({ columns: h.columns, col: h.col, settings: h.settings as ReflectivityFftSettings }),
  },
  {
    name: "Film thickness (FFT)",
    useIt: useFftThickness as () => Handle,
    api: fftMock,
    changes: {
      wavelength: (h) => h.setWavelength(1.7889),
      twoThetaMin: (h) => h.setTwoThetaMin(12),
      twoThetaMax: (h) => h.setTwoThetaMax(48),
      windowFn: (h) => h.setWindowFn("blackman"),
      maxThicknessNm: (h) => h.setMaxThicknessNm(123),
      xAxis: (h) => h.setXAxisChoice("q_inv_angstrom"),
    },
    batch: (h) => fftThicknessBatchItem(dataset, "R", (h as Handle & { batchSettings: FftThicknessSettings }).batchSettings),
    preset: (h) => fftPreset({ columns: h.columns, col: h.col, settings: h.settings as FftThicknessSettings }),
  },
];

describe.each(tools)("$name: every setting reaches the request, the batch, the record and the preset", (tool) => {
  it("the table of edits covers exactly the keys of the hook's settings object", () => {
    const hook = renderHook(() => tool.useIt());
    expect(Object.keys(hook.result.current.settings).sort()).toEqual(Object.keys(tool.changes).sort());
  });

  it.each(Object.keys(tool.changes))("changing %s changes all four", async (key) => {
    const base = await observe(tool, null);
    const changed = await observe(tool, tool.changes[key]);
    expect(changed.body, `${key}: request`).not.toBe(base.body);
    expect(changed.batch, `${key}: batch request`).not.toBe(base.batch);
    expect(changed.recorded, `${key}: recorded inputs`).not.toBe(base.recorded);
    expect(changed.preset, `${key}: preset`).not.toBe(base.preset);
  });
});

describe("a typed Qc that is not a positive number blocks the live run and the batch with the same message", () => {
  it("is refused before any request", async () => {
    const hook = renderHook(() => useReflectivityFft());
    act(() => { hook.result.current.setQcMode("set"); });
    await act(async () => { await hook.result.current.compute(); });
    const live = hook.result.current.error;
    expect(live).toMatch(/critical edge Qc must be a positive number/);
    await expect(reflectivityFftBatchItem(dataset, "R", hook.result.current.settings, "deg")).rejects.toThrow(live!);
    expect(reflMock).not.toHaveBeenCalled();
  });
});
