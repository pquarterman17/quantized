// Map stack fit, U1: a map that pairs as another listed map's error map is not ticked as a
// layer by default (ticking it corrupts the stack), but the user can still tick it.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildAnalysisCommands } from "../../../commands/analysisCommands";
import type { DataStruct, FitModel } from "../../../lib/types";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import { useApp } from "../../../store/useApp";
import AnalysisExtrasHost from "../analysisextras/AnalysisExtrasHost";

const { modelsMock } = vi.hoisted(() => ({ modelsMock: vi.fn() }));
vi.mock("../../../lib/api/mapStackFit", () => ({ submitStackFit: vi.fn() }));
vi.mock("../../../lib/api/curvefit", () => ({ listFitModels: modelsMock }));

const grid = (): DataStruct => ({
  time: [0, 1, 0, 1], values: [[0, 0, 1], [1, 0, 2], [0, 1, 3], [1, 1, 4]],
  labels: ["x", "y", "Intensity"], units: ["mm", "mm", "cts"],
  metadata: { is2D: true, map_shape: [2, 2], map_grid: "native" },
});
const LIN: FitModel = { name: "Linear", category: "Polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [null, null], ub: [null, null] };
const G = (n: string) => `${n} · grid Linear`;

beforeEach(() => {
  modelsMock.mockResolvedValue({ models: [LIN] });
  useAnalysisExtras.setState({ open: [] });
  const names = [G("m300.csv"), G("m300_err.csv"), G("m350.csv"), G("m400.csv"), G("m400d.csv")];
  useApp.setState({
    datasets: names.map((name, i) => ({ id: `m${i}`, name, data: grid() })),
    activeId: "m0", analysisResults: [], staleDatasets: [], staleFits: [], recalcMode: "manual", status: "",
  });
});

describe("Map stack fit default ticks", () => {
  it("leaves paired error maps unticked, and the user can still tick one", async () => {
    render(<AnalysisExtrasHost />);
    const cmd = buildAnalysisCommands(useApp.getState).find((c) => c.id === "map-stack-fit")!;
    act(() => cmd.run());
    const box = async (n: string) => (await screen.findByLabelText(G(n))) as HTMLInputElement;
    expect((await box("m300.csv")).checked).toBe(true);
    expect((await box("m350.csv")).checked).toBe(true);
    expect((await box("m400.csv")).checked).toBe(true);
    expect((await box("m300_err.csv")).checked).toBe(false);
    expect((await box("m400d.csv")).checked).toBe(false);
    fireEvent.click(await box("m300_err.csv"));
    expect((await box("m300_err.csv")).checked).toBe(true);
  });

  it("with an error map focused, its partner is the layer and the error map is not", async () => {
    // m400d.csv is m400.csv's error map: focusing it must not tick it as a layer
    useApp.setState({ activeId: "m4" });
    render(<AnalysisExtrasHost />);
    const cmd = buildAnalysisCommands(useApp.getState).find((c) => c.id === "map-stack-fit")!;
    act(() => cmd.run());
    const box = async (n: string) => (await screen.findByLabelText(G(n))) as HTMLInputElement;
    expect((await box("m400d.csv")).checked).toBe(false);
    expect((await box("m400.csv")).checked).toBe(true);
    expect((await box("m300.csv")).checked).toBe(true);
    expect((await box("m300_err.csv")).checked).toBe(false);
    fireEvent.click(await box("m400d.csv"));
    expect((await box("m400d.csv")).checked).toBe(true); // the user can still tick it
  });

  it("a focused map that pairs with nothing stays ticked", async () => {
    useApp.setState({ activeId: "m2" }); // m350.csv: no error map, and nobody's error map
    render(<AnalysisExtrasHost />);
    const cmd = buildAnalysisCommands(useApp.getState).find((c) => c.id === "map-stack-fit")!;
    act(() => cmd.run());
    expect(((await screen.findByLabelText(G("m350.csv"))) as HTMLInputElement).checked).toBe(true);
  });
});
