// The beam divergence is sent with a channel (`angular_divergence`), not as a parameter: a fit that used it is
// out of date once it changes.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { reflFit, reflPresets } from "../../../lib/api/reflectivity";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { fitResponse, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { useBoth } from "./reflWsHarness.testkit";
import { setDivergence } from "./reflWsSetValues";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));

const model = () => useReflWorkspace.getState().model!;
const diverge = (v: number) => act(() => useReflWorkspace.setState({ model: setDivergence(model(), "S1", v) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [xrrDataset("xrr")], activeId: "xrr", status: "", fitOverlay: null, reflectivitySeed: null, plotWindows: [] });
});
afterEach(cleanup);

it("a fit with sample broadening goes out of date when the beam divergence changes", async () => {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.session.model?.data).toHaveLength(1));
  act(() => useReflWsSettings.getState().patch({ lambda: 1.5406 }));
  act(() => useReflWorkspace.setState({ model: { ...model(), globals: { ...model().globals, broadening: { value: 0.01, vary: false, min: null, max: null } } } }));
  diverge(0.02);
  vi.mocked(reflFit).mockResolvedValue(fitResponse());
  await act(async () => {
    await view.result.current.fit.run();
  });
  expect(vi.mocked(reflFit).mock.calls[0][0].channels[0]).toMatchObject({ angular_divergence: 0.02, wavelength: 1.5406 });
  await waitFor(() => expect(view.result.current.fit.result).not.toBeNull());
  expect(view.result.current.fit.stale).toBe(false);
  diverge(0.05);
  await waitFor(() => expect(view.result.current.fit.stale).toBe(true));
});
