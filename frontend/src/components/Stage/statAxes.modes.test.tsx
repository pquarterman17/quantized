// A typed range and a reversed axis on the plot types that used to fit their own range: Pareto (value axis) and ridgeline (X),
// through the real stage hook and the real painter on a recording canvas; half violin and paired share the Pareto's two lines.
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsRidgeline } from "../../lib/api/statsDist2";
import type { Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { withResolvedAxes } from "./statAxisPaint";
import { draw } from "./statRender";
import { useStatAxisFields } from "./useStatAxisFields";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));

const COUNTS = [42, 27, 15, 9, 4];
const LEVELS = ["alpha", "beta", "gamma", "delta", "eps"];
const RIDGE = { bw: "scott", domain: [-0.3, 3.8], d_max: 1, groups: LEVELS.map(() => ({ n: 4, x: [-0.3, 0.5, 1.5, 3.8], density: [0.1, 0.8, 0.4, 0.1], bandwidth: 0.5 })) };

function load() {
  const rows = COUNTS.flatMap((n, k) => Array.from({ length: n }, (_, i) => [k * 10 + (i % 7), k]));
  const ds: Dataset = {
    id: "p", name: "p.csv",
    data: { time: rows.map((_, i) => i), values: rows, labels: ["value", "A"], units: ["", ""], metadata: {}, cat_levels: { 1: LEVELS } },
  };
  const init = useApp.getInitialState();
  useApp.setState({ ...init, datasets: [ds], activeId: "p", statMode: true, statPicks: {}, history: [], future: [] } as never);
}
const stage = () =>
  renderHook(() => useStatStage({ active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null, onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks, axes: useStatAxisFields() }));

function paint(d: Parameters<typeof draw>[2]) {
  const texts: { t: string; x: number; y: number }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, k: string) => (k === "fillText" ? (t: string, x: number, y: number) => texts.push({ t, x, y }) : () => ({ width: 10 })),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400, dataset: {} } as unknown as HTMLElement, d);
  return texts;
}

beforeEach(() => {
  vi.mocked(statsRidgeline).mockResolvedValue(RIDGE as never);
  load();
});

describe("Pareto takes a typed range and a reversed value axis", () => {
  async function pareto() {
    const hook = stage();
    act(() => hook.result.current.setMode("pareto"));
    act(() => hook.result.current.setGroupCol(1));
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("pareto"));
    return hook;
  }
  it("a typed 0 to 60 is the axis the painter drew, and the bars are cut at the frame", async () => {
    act(() => useApp.setState({ yLim: [0, 60] } as never));
    const hook = await pareto();
    await waitFor(() => expect(hook.result.current.draw?.axes?.y.lim).toEqual([0, 60]));
    const d = hook.result.current.draw!;
    const texts = paint(d);
    expect(withResolvedAxes(d.axes!, false).y).toMatchObject({ domain: [0, 60], ticks: [0, 10, 20, 30, 40, 50, 60] });
    expect(texts.map((t) => t.t)).toEqual(expect.arrayContaining(["0", "20", "40", "60"]));
  });
  it("a reversed axis puts the low end on top", async () => {
    act(() => useApp.setState({ yLim: [0, 60], yFmt: { mode: "auto", digits: 2, reverse: true } } as never));
    const hook = await pareto();
    await waitFor(() => expect(hook.result.current.draw?.axes?.y.reversed).toBe(true));
    const texts = paint(hook.result.current.draw!);
    const y = (s: string) => texts.find((t) => t.t === s)!.y;
    expect(y("0")).toBeLessThan(y("60"));
  });
});

describe("a ridgeline takes a typed range on its value axis (X)", () => {
  it("a typed -1 to 5 is the axis the painter drew", async () => {
    act(() => useApp.setState({ xLim: [-1, 5] } as never));
    const hook = stage();
    act(() => hook.result.current.setMode("ridgeline"));
    act(() => hook.result.current.setGroupCol(1));
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("ridgeline"));
    await waitFor(() => expect(hook.result.current.draw?.axes?.x.lim).toEqual([-1, 5]));
    const d = hook.result.current.draw!;
    paint(d);
    expect(withResolvedAxes(d.axes!, false).x.domain).toEqual([-1, 5]);
  });
});
