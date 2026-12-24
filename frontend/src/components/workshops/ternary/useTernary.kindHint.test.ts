// The gallery's "Ternary map" tile sets a kind hint and opens the workshop, so
// both of the hook's effects run on the same mount: the hint must be applied ON
// TOP of the dataset's saved picks, not on the initial placeholders.

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_TERNARY_FIELD } from "../../../lib/ternaryProject";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useAuxFigureStore } from "./auxFigureStore";
import { useTernary } from "./useTernary";

const data: DataStruct = {
  time: [0, 1], values: [[1, 2, 3, 4], [4, 3, 2, 1]], labels: ["P", "Q", "R", "S"], units: ["", "", "", ""], metadata: {},
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  useApp.setState({
    datasets: [{ id: "t", name: "t", data }],
    activeId: "t",
    ternaryFigures: { t: { picks: { a: 2, b: 1, c: 0, colorBy: 3 }, field: DEFAULT_TERNARY_FIELD } },
  });
});

describe("opening on a kind hint", () => {
  it("keeps the saved picks and only changes the kind", () => {
    useAuxFigureStore.setState({ ternaryKindHint: "contour" });
    const { result } = renderHook(() => useTernary());
    expect(result.current.picks).toEqual({ a: 2, b: 1, c: 0, colorBy: 3 });
    expect(result.current.field.kind).toBe("contour");
    expect(useApp.getState().ternaryFigures["t"].picks).toEqual({ a: 2, b: 1, c: 0, colorBy: 3 });
    expect(useAuxFigureStore.getState().ternaryKindHint).toBeNull();
  });
});
