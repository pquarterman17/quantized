import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useApp } from "../../../store/useApp";
import { useFieldPlot } from "./useFieldPlot";

vi.mock("../ternary/auxFigurePreview", () => ({ useFigurePreview: () => ({ url: null, busy: false, error: null }) }));

const sheet = (labels: string[]) => ({
  id: "d", name: "d",
  data: { time: [0, 1], values: [labels.map((_, i) => i), labels.map((_, i) => i + 1)], labels, units: labels.map(() => ""), metadata: {} },
});

describe("useFieldPlot", () => {
  it("keeps the picks on their columns when a column before them is removed", () => {
    useApp.setState({ datasets: [sheet(["q", "x", "y", "u", "v"])], activeId: "d" });
    const { result } = renderHook(() => useFieldPlot());
    expect(result.current.picks).toEqual({ x: 1, y: 2, u: 3, v: 4 });
    act(() => useApp.setState({ datasets: [sheet(["x", "y", "u", "v"])] }));
    expect(result.current.picks).toEqual({ x: 0, y: 1, u: 2, v: 3 });
  });
});
