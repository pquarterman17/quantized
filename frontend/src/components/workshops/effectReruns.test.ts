// Effects whose dependency lists were completed (BUG-043) must still run only
// when an input changes: an unrelated store write or a plain re-render must not
// re-fetch, reset state or re-register anything. Every dependency-list effect
// that runs under each hook is counted, by call site.

import { act, cleanup, renderHook } from "@testing-library/react";
import { useMemo } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useLazyPlotParts } from "../Stage/useLazyPlotParts";
import { useMapColumnPicks } from "../Stage/useMapColumnPicks";
import { useStatStagePicks } from "../Stage/useStatStagePicks";
import { useAnalysisRange } from "./analysisselection/useAnalysisRange";
import { useCombineScans } from "./combinescans/useCombineScans";
import { useForceCurve } from "./forcecurve/useForceCurve";
import { useFunctionPlot } from "./functionplot/useFunctionPlot";
import { useGraphBuilder } from "./graphbuilder/useGraphBuilder";
import { useMultivar } from "./multivar/useMultivar";
import { useProfiler } from "./profiler/useProfiler";
import { useQuickConvert } from "./quickconvert/useQuickConvert";
import { useReflWsSession } from "./reflworkspace/useReflWsSession";
import { useResampleRange } from "./resample/useResampleRange";
import { useRoiCuts } from "./roicuts/useRoiCuts";
import { useRsm } from "./rsm/useRsm";
import { useSans } from "./sans/useSans";
import { useSignalRange } from "./signalprocessing/useSignalRange";
import { useStatsTests } from "./statstests/useStatsTests";
import { useTernary } from "./ternary/useTernary";
import { useFollowColumnPicks } from "./useFollowColumnPicks";

const runs = vi.hoisted(() => new Map<string, number>());
vi.mock("react", async (orig) => {
  const R = await orig<typeof import("react")>();
  const counted = (real: typeof R.useEffect) => (effect: Parameters<typeof R.useEffect>[0], deps?: unknown[]) => {
    const site = R.useRef<string | null>(null);
    site.current ??= (new Error().stack ?? "").split("\n").find((l) => l.includes("/src/") && !l.includes("effectReruns"))?.match(/(src\/[^:)]+:\d+)/)?.[1] ?? "";
    real(() => {
      // An effect with no list runs after every render by design.
      if (deps && site.current) runs.set(site.current, (runs.get(site.current) ?? 0) + 1);
      return effect();
    }, deps);
  };
  const patched = { ...R, useEffect: counted(R.useEffect), useLayoutEffect: counted(R.useLayoutEffect) };
  return { ...patched, default: patched };
});

const sheet: Dataset = {
  id: "d",
  name: "d",
  data: {
    time: [0, 1, 2, 3, 4, 5],
    values: [0, 1, 2, 3, 4, 5].map((i) => [i, i * i, i % 2, i + 1]),
    labels: ["a", "b", "c", "d"],
    units: ["", "", "", ""],
    metadata: {},
  },
  channelTypes: { 2: "nominal" },
};

// Callbacks the real callers keep stable (the store's `clearStatStageSeed`).
const noop = () => {};
// Not from the audit: its `records` list is new each render, and the effect returns early without a request.
const ALREADY_PER_RENDER = ["src/components/workshops/reflectivity/useReflFitHistory.ts"];

const HOOKS: [string, () => unknown][] = [
  ["useLazyPlotParts", () => useLazyPlotParts([], "zoom", () => {}, { texts: [], overlays: false })],
  ["useMapColumnPicks", () => useMapColumnPicks(useApp((s) => s.datasets[0] ?? null))],
  ["useStatStagePicks", () => useStatStagePicks({ active: useApp((s) => s.datasets[0] ?? null), categoricalCols: [], seed: null, onSeedConsumed: noop })],
  ["useAnalysisRange", () => useAnalysisRange("sans", useApp((s) => s.datasets[0] ?? null))],
  ["useCombineScans", useCombineScans],
  ["useForceCurve", useForceCurve],
  ["useFunctionPlot", useFunctionPlot],
  ["useGraphBuilder", useGraphBuilder],
  ["useMultivar", useMultivar],
  ["useProfiler", useProfiler],
  ["useQuickConvert", () => useQuickConvert(false)],
  ["useReflWsSession", useReflWsSession],
  ["useResampleRange", () => {
    const active = useApp((s) => s.datasets[0]);
    return useResampleRange(useMemo(() => (active ? [active] : []), [active]), undefined);
  }],
  ["useRoiCuts", useRoiCuts],
  ["useRsm", useRsm],
  ["useSans", useSans],
  ["useSignalRange", () => useSignalRange(useApp((s) => s.datasets[0] ?? null), 4)],
  ["useStatsTests", useStatsTests],
  ["useTernary", useTernary],
  ["useFollowColumnPicks", () => useFollowColumnPicks(useApp((s) => s.datasets[0] ?? null), () => {})],
];

const initial = useApp.getState();
beforeEach(() => {
  vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
  useApp.setState({ datasets: [sheet], activeId: "d" });
});
afterEach(() => {
  cleanup();
  useApp.setState(initial, true);
  vi.unstubAllGlobals();
});

describe("effects do not re-run without an input change", () => {
  it.each(HOOKS)("%s", async (_name, hook) => {
    const { rerender } = renderHook(() => hook());
    await act(async () => {});
    const settled = new Map(runs);
    for (let i = 0; i < 3; i++) {
      await act(async () => useApp.setState({ status: `unrelated ${i}` }));
      rerender();
    }
    const again = [...runs]
      .filter(([site, n]) => n !== settled.get(site) && !ALREADY_PER_RENDER.some((file) => site.startsWith(file)))
      .map(([site, n]) => `${site} +${n - (settled.get(site) ?? 0)}`);
    expect(again).toEqual([]);
  });

  it("counts the effects it watches", () => {
    expect(runs.size).toBeGreaterThan(20);
  });
});
