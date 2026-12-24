import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../../../store/useApp";
import { useCombineScans } from "./useCombineScans";

vi.mock("../../../lib/transformCombine", async (orig) => ({
  ...(await orig<typeof import("../../../lib/transformCombine")>()),
  computeCombine: vi.fn(async (_p: unknown, inputs: { data: { values: number[][] } }[]) => ({
    curves: [{ label: `first=${inputs[0]!.data.values[0]![0]}`, curve: {}, yTitle: "" }],
    warnings: [],
  })),
}));

const scan = (id: string, x0: number, y: number) => ({
  id, name: id,
  data: { time: [x0, x0 + 1], values: [[y], [y]], labels: ["I"], units: ["counts"], metadata: { counting_time: 1 } },
});

beforeEach(() => {
  vi.useFakeTimers();
  useApp.setState({ datasets: [scan("a", 0, 10), scan("b", 1, 20)], selectedIds: ["a", "b"], activeId: "a" });
});
afterEach(() => vi.useRealTimers());

const settle = () => act(() => vi.advanceTimersByTimeAsync(400));

describe("useCombineScans", () => {
  it("recombines when a source worksheet's data changes while the window is open", async () => {
    const { result } = renderHook(() => useCombineScans());
    await settle();
    expect(result.current.curves[0]?.label).toBe("first=10");
    expect(result.current.fresh).toBe(true);
    // A correction, an Undo or a re-import replaces a source's data.
    act(() => useApp.setState({ datasets: [scan("a", 0, 99), useApp.getState().datasets[1]!] }));
    expect(result.current.fresh).toBe(false); // Save is blocked on the old curve
    await settle();
    expect(result.current.curves[0]?.label).toBe("first=99");
    expect(result.current.fresh).toBe(true);
  });
});
