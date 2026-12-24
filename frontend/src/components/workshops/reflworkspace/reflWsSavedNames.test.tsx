// The names of the layers survive a saved fit: a fit that moves nickel's SLD is no preset any more, and a typed name never was.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { reflFit, reflPresets } from "../../../lib/api/reflectivity";
import { parseWorkspace, serializeWorkspace } from "../../../lib/workspace";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { fitResponse, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { recordsFor } from "../reflectivity/reflFitRecord";
import { fromRecord } from "./reflWsFromLegacy";
import { useBoth } from "./reflWsHarness.testkit";
import { starterModel } from "./reflWsModelOps";
import { useReflWsLive } from "./useReflWsLive";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));

beforeEach(() => {
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  vi.mocked(reflFit).mockResolvedValue(fitResponse());
  useReflWsLive.getState().clear();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [xrrDataset("xrr")], activeId: "xrr" });
});

it("a renamed layer and a material whose SLD moved keep their names after save, open and restore", async () => {
  const { result } = renderHook(() => useBoth());
  await waitFor(() => expect(useReflWorkspace.getState().model?.data.length).toBe(1));
  const m = useReflWorkspace.getState().model!;
  const film = { ...m.layers[1], preset: "", sld: { ...m.layers[1].sld, value: m.layers[1].sld.value * 1.01 } };
  const cap = { ...film, id: "cap", name: "Native oxide", sld: { ...film.sld, value: 3e-6 } };
  const layers = [m.layers[0], cap, film, m.layers[2]];
  act(() => useReflWorkspace.getState().setModel({ ...m, layers }));
  await act(() => result.current.fit.run());
  const [back] = parseWorkspace(JSON.stringify(JSON.parse(serializeWorkspace({ datasets: useApp.getState().datasets })))).datasets;
  const restored = fromRecord(recordsFor(back)[0], [back], TEST_PRESETS);
  if (typeof restored === "string") throw new Error(restored);
  expect(restored.model.layers.map((l) => l.name)).toEqual(layers.map((l) => l.name));
});

it("names nobody changed are not written, so the records of simple fits stay as they were", async () => {
  const { result } = renderHook(() => useBoth());
  await waitFor(() => expect(useReflWorkspace.getState().model?.data.length).toBe(1));
  expect(useReflWorkspace.getState().model!.layers.map((l) => l.name)).toEqual(starterModel(TEST_PRESETS, "xray").layers.map((l) => l.name));
  await act(() => result.current.fit.run());
  expect(recordsFor(useApp.getState().datasets[0])[0].model.layers.some((l) => "name" in l)).toBe(false);
});
