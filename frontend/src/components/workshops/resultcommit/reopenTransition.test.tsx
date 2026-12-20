// "Open in Transition": the table the tab commits records the method, comparison and window and the channels it ran on,
// reopens on its source with them restored, and refuses (with the reason) when its source is gone.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { magneticTransitionTemperature, type TransitionResponse } from "../../../lib/api/magneticTransition";
import type { Dataset } from "../../../lib/types";
import { useToolReopen } from "../../../store/toolReopen";
import { openCommittedResultInTool } from "../../../store/toolReopenOpen";
import { useApp } from "../../../store/useApp";
import { useTransition } from "../magtools/useTransition";

vi.mock("../../../lib/api/magneticTransition", () => ({ magneticTransitionTemperature: vi.fn() }));

const source = (): Dataset => ({
  id: "src", name: "mt.dat",
  data: {
    time: Array.from({ length: 30 }, (_, i) => 5 + 5 * i), values: Array.from({ length: 30 }, (_, i) => [1 / (1 + i)]),
    labels: ["Moment"], units: ["emu"], metadata: { x_column_name: "Temperature", x_column_unit: "K" },
  },
});
const response = {
  branches: [{
    label: "warming", direction: "warming", n_points: 30, n_rows: 30, t_min: 5, t_max: 150, window_k: 9, window_auto: false, spacing_k: 5,
    noise: 0.01, noise_relative: 0.01, suggested_method: "steepest", suggestion_reason: "",
    results: [{ method: "chi_peak", label: "Peak of the susceptibility", ok: true, t: 60, err: 2, code: "ok", reason: "", notes: [] }],
    curve: { t: [5, 10], m: [1, 2], dmdt: [0, 0] },
  }],
  hysteresis: [], notes: [], suggested_method: "steepest", suggestion_reason: "",
} as unknown as TransitionResponse;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(magneticTransitionTemperature).mockResolvedValue(response);
  useToolReopen.setState({ sessions: {} });
  useApp.setState({
    datasets: [source()], activeId: "src", xKey: null, yKeys: null, seriesOrder: null, status: "", analysisResults: [],
    history: [], future: [], staleDatasets: [], staleFits: [], recalcMode: "manual", magToolsOpen: false,
    resolveDataset: async (id: string) => useApp.getState().datasets.find((d) => d.id === id),
  });
});

async function commitTable(): Promise<void> {
  const hook = renderHook(() => useTransition());
  act(() => { hook.result.current.setChoice("chi_peak"); hook.result.current.setAutoWindow(false); hook.result.current.setWindow(9); });
  await act(async () => { await hook.result.current.run(); });
  act(() => hook.result.current.commit("table"));
  hook.unmount();
}

describe("Open in Transition", () => {
  it("records the settings and channels, and reopens on them", async () => {
    await commitTable();
    const result = useApp.getState().analysisResults[0]!;
    expect(result.producer.id).toBe("mag-transition");
    expect(result.parameters!["settings"]).toMatchObject({ choice: "chi_peak", autoWindow: false, window: 9, compare: false });
    act(() => { expect(openCommittedResultInTool(result.id)).toBe(true); });
    expect(useApp.getState().magToolsOpen).toBe(true);
    expect(useToolReopen.getState().sessions["mag-transition"]!.sourceId).toBe("src");
    const { result: t } = renderHook(() => useTransition());
    expect(t.current.choice).toBe("chi_peak");
    expect(t.current.autoWindow).toBe(false);
    expect(t.current.window).toBe(9);
  });

  it("a deleted source opens the tool with no settings and says so", async () => {
    await commitTable();
    const id = useApp.getState().analysisResults[0]!.id;
    useApp.setState((s) => ({ datasets: s.datasets.filter((d) => d.id !== "src") }));
    act(() => { expect(openCommittedResultInTool(id)).toBe(true); });
    const session = useToolReopen.getState().sessions["mag-transition"]!;
    expect(session.seed).toBeNull();
    expect(session.notice).toContain("no longer exists");
  });
});
