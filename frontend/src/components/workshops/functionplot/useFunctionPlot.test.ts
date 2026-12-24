import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { readFunctionDef } from "../../../lib/functionPlot";
import { useApp } from "../../../store/useApp";
import { useFunctionPlot } from "./useFunctionPlot";

describe("useFunctionPlot", () => {
  it("writes a 0 typed into a cleared parameter box", () => {
    useApp.setState({ datasets: [], activeId: null, history: [], future: [] });
    const { result } = renderHook(() => useFunctionPlot());
    act(() => result.current.setExpr("x+c"));
    act(() => result.current.setParam("c", 5));
    act(() => result.current.add());
    const stored = () => readFunctionDef(useApp.getState().datasets.find((d) => readFunctionDef(d)))?.params;
    expect(stored()).toEqual({ c: 5 });
    act(() => result.current.setParam("c", undefined)); // the box is cleared
    act(() => result.current.setParam("c", 0)); // and 0 typed
    expect(stored()).toEqual({ c: 0 });
  });
});
