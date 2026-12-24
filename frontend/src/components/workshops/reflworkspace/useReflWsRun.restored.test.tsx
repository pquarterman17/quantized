// The "a fit was put back" counter (reflWsUndo) outlives the workspace. Coming
// back to it must not treat an earlier Undo as a new one: that restamped an
// out-of-date fit as current, and Apply would then write its stale values.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflFitKey } from "../reflectivity/reflFitRunPrep";
import { DEFAULT_SETTINGS } from "../reflectivity/reflFitData";
import { useApp } from "../../../store/useApp";
import { xrrDataset } from "../reflectivity/reflFit.testkit";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsRun, type ReflWsRunPlan } from "./useReflWsRun";
import { resetUndoForTests, useReflUndo } from "./reflWsUndo";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));

const bind = { datasetId: "xrr", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: "none" as const };
const plan = {
  request: { parameters: [], channels: [{}] },
  bindings: [bind],
  settings: { ...DEFAULT_SETTINGS },
  model: { layers: [], radiation: "neutron" },
} as unknown as ReflWsRunPlan;

beforeEach(() => {
  resetUndoForTests();
  useReflWsLive.getState().clear();
  useApp.setState({ datasets: [xrrDataset()] });
});

describe("returning to the workspace after an earlier Undo", () => {
  it("leaves an out-of-date fit out of date", () => {
    const otherKey = reflFitKey([bind], { ...DEFAULT_SETTINGS }, ["edited since"], []);
    useReflWsLive.getState().set({ result: { parameters: [] } as never, launched: { key: otherKey, data: {} } });
    useReflUndo.setState({ restored: 1 });
    const { result } = renderHook(() => useReflWsRun(plan));
    act(() => undefined);
    expect(result.current.stale).toBe(true);
  });
});
