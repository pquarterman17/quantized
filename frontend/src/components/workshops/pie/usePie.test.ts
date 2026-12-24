import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useApp } from "../../../store/useApp";
import { usePie } from "./usePie";

vi.mock("./usePieMap", () => ({ usePieMap: () => ({ wedges: [], url: null, busy: false, error: null }) }));

const sheet = (labels: string[]) => ({
  id: "d", name: "d",
  data: { time: [1, 2], values: [labels.map((_, i) => i + 1), labels.map((_, i) => i + 2)], labels, units: labels.map(() => ""), metadata: {} },
});

describe("usePie", () => {
  it("keeps a ring on its column when a column before it is removed", () => {
    useApp.setState({ datasets: [sheet(["a", "b", "c"])], activeId: "d" });
    const { result } = renderHook(() => usePie());
    act(() => result.current.setRing(0, 2));
    act(() => useApp.setState({ datasets: [sheet(["b", "c"])] }));
    expect(result.current.picks.values).toEqual([1]);
  });
});
