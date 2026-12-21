import { act, renderHook, waitFor } from "@testing-library/react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflFit, reflPresets, type ReflFitResult } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import FitMixtureOption from "./FitMixtureOption";
import { fitResponse, TEST_PRESETS } from "./reflFit.testkit";
import { mixtureRows } from "./reflMixture";
import { fitPlotPanels } from "./reflFitResiduals";
import { liveCurves } from "./reflFitCurves";
import { useReflFit } from "./useReflFit";
import { useReflMixture } from "./useReflMixture";
import { useReflectivity } from "./useReflectivity";

vi.mock("uplot", async () => ({ default: (await import("./reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({
  reflPresets: vi.fn(),
  reflSimulate: vi.fn(),
  reflSldProfile: vi.fn(),
  reflFit: vi.fn(),
}));

const Q = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06];
const XRR = {
  id: "xrr",
  name: "film.refl",
  data: {
    time: Q,
    values: Q.map((q, i) => [1 / (1 + 100 * q * i), 0.01, 1e-4]),
    labels: ["Intensity", "uncertainty", "resolution"],
    units: ["arb. units", "arb. units", "1/Ang"],
    metadata: { x_column_unit: "1/Ang" },
  },
  errorRoles: [
    { channel: 1, target: 0, axis: "y", side: "both" },
    { channel: 2, target: -1, axis: "x", side: "both" },
  ],
} as Dataset;

function useAll() {
  const refl = useReflectivity();
  const mixture = useReflMixture();
  const fit = useReflFit({ ...refl, mixture });
  return { refl, mixture, fit };
}

async function mount() {
  const view = renderHook(() => useAll());
  await waitFor(() => expect(view.result.current.refl.presets).toHaveLength(TEST_PRESETS.length));
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  useApp.setState({ datasets: [XRR], activeId: "xrr", status: "", fitOverlay: null, reflectivitySeed: null });
});

describe("mixture of two stacks", () => {
  it("is off by default: a plain fit sends no second-stack parameter", async () => {
    vi.mocked(reflFit).mockResolvedValue(fitResponse());
    const { result } = await mount();
    expect(result.current.mixture.on).toBe(false);
    await act(async () => {
      await result.current.fit.run();
    });
    const names = vi.mocked(reflFit).mock.calls[0][0].parameters.map((p) => p.name);
    expect(names.some((n) => n.startsWith("B.") || n === "mix.fraction")).toBe(false);
  });

  it("when on, sends the second stack and a fitted fraction, with the substrate tied to the first stack", async () => {
    vi.mocked(reflFit).mockResolvedValue(fitResponse());
    const { result } = await mount();
    act(() => result.current.mixture.setOn(true, result.current.refl.layers, "bare"));
    expect(result.current.mixture.layers).toHaveLength(2);
    await act(async () => {
      await result.current.fit.run();
    });
    const params = vi.mocked(reflFit).mock.calls[0][0].parameters;
    const by = Object.fromEntries(params.map((p) => [p.name, p]));
    expect(by["mix.fraction"]).toMatchObject({ vary: true, min: 0, max: 1, tie: null });
    expect(by["B.L1.sld"].tie).toBe("L2.sld");
    expect(by["B.L1.roughness"].tie).toBe("L2.roughness");
    expect(by["B.L0.sld"].tie).toBe("L0.sld");
    expect(by["B.L1.sld"].value).toBe(by["L2.sld"].value); // a tied row shows its target
  });

  it("an edit of the fraction or a tie reaches the table; applying a fit writes the fraction back", async () => {
    const { result } = await mount();
    act(() => result.current.mixture.setOn(true, result.current.refl.layers, "copy"));
    expect(result.current.mixture.layers).toHaveLength(3);
    act(() => result.current.fit.setParam("mix.fraction", { value: 0.4 }));
    expect(result.current.fit.params.find((p) => p.name === "mix.fraction")?.value).toBe(0.4);
    act(() => result.current.fit.setParam("B.L1.thickness", { vary: true }));
    expect(result.current.fit.params.find((p) => p.name === "B.L1.thickness")?.vary).toBe(true);
  });

  it("names both stacks, with their shares, in the plot legend", () => {
    const res: ReflFitResult = fitResponse({
      sld_profiles: [
        { spin: null, stack: "stack 1 · 92.0 %", z: [0, 1], sld: [0, 1e-6] },
        { spin: null, stack: "stack 2 · 8.0 %", z: [0, 1], sld: [0, 2e-6] },
      ],
    });
    const panels = fitPlotPanels(liveCurves(res), "dr");
    expect(panels.sld?.series.map((s) => s.label)).toEqual(["SLD (stack 1 · 92.0 %)", "SLD (stack 2 · 8.0 %)"]);
    expect(panels.sld?.yTitle).toBe("SLD (Å⁻²)"); // the stacks go in a key, not a long axis title
    expect(panels.reflectivity?.yTitle).toBe("R");
    expect(panels.reflectivity?.series.map((s) => s.label)).toContain("mixed model");
  });

  it("the option is a checkbox that is unchecked until chosen", () => {
    const setOn = vi.fn();
    const mixture = { on: false, layers: [], setOn } as unknown as Parameters<typeof FitMixtureOption>[0]["mixture"];
    render(<FitMixtureOption mixture={mixture} first={[]} presets={TEST_PRESETS} radiation="neutron" disabled={false} />);
    const box = screen.getByRole("checkbox") as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(setOn).toHaveBeenCalledWith(true, [], "bare");
  });

  it("rows: the fraction is bounded 0..1", () => {
    const rows = mixtureRows({ layers: [], fraction: 0.2, overrides: {} }, 3, TEST_PRESETS, "neutron", false);
    expect(rows).toEqual([expect.objectContaining({ name: "mix.fraction", min: 0, max: 1, vary: true })]);
  });

  it("a run stores the second stack with the fit; Restore fit setup brings the option back", async () => {
    vi.mocked(reflFit).mockResolvedValue(fitResponse());
    const { result } = await mount();
    act(() => result.current.mixture.setOn(true, result.current.refl.layers, "bare"));
    act(() => result.current.fit.setParam("mix.fraction", { value: 0.3, min: 0.1, max: 0.5 }));
    await act(async () => {
      await result.current.fit.run();
    });
    expect(result.current.fit.liveRecord?.model.mixture).toMatchObject({ fraction: 0.3 });
    act(() => result.current.mixture.setOn(false, result.current.refl.layers, "bare"));
    expect(result.current.mixture.on).toBe(false);
    act(() => result.current.fit.history.restore());
    await waitFor(() => expect(result.current.mixture.on).toBe(true));
    const row = result.current.fit.params.find((p) => p.name === "mix.fraction");
    expect(row).toMatchObject({ value: 0.3, min: 0.1, max: 0.5, vary: true });
    expect(result.current.mixture.layers).toHaveLength(2);
  });

  it("the second stack offers no graded layers and says so", () => {
    const layers = [
      { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
      { preset: "Nickel", thickness: 5, roughness: 1, sld: 0 },
      { preset: "Silicon", thickness: 0, roughness: 1, sld: 0 },
    ];
    const mixture = { on: true, layers, setOn: vi.fn(), updateLayer: vi.fn(), removeLayer: vi.fn(), addLayer: vi.fn() } as unknown as Parameters<typeof FitMixtureOption>[0]["mixture"];
    render(<FitMixtureOption mixture={mixture} first={[]} presets={TEST_PRESETS} radiation="neutron" disabled={false} />);
    expect(screen.queryByRole("option", { name: "Graded (spline)" })).toBeNull();
    expect(screen.getByText(/flat layers only/)).toBeTruthy();
  });
});
