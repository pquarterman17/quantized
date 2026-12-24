// The builder bound to a worksheet that is not the active one (#8i) when that worksheet goes away.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../../store/useApp";
import { useGraphBuilder } from "./useGraphBuilder";

const DATA = { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["y"], units: [""], metadata: {} };
const sheets = [{ id: "d1", name: "a", data: DATA }, { id: "d2", name: "b", data: DATA }];
const seed = {
  version: 1 as const,
  zones: { x: null, y: [{ datasetId: "d2", channel: 0 }], group: null, facet: null, yErr: [], xErr: null },
  mark: "scatter" as const,
};

beforeEach(() => useApp.setState({ datasets: sheets, activeId: "d1", graphBuilderSeed: seed, activePlotSpecId: null }));

describe("useGraphBuilder bound to a non-active worksheet", () => {
  it("wipes the wells when that worksheet is removed", () => {
    const { result } = renderHook(() => useGraphBuilder());
    expect(result.current.datasetId).toBe("d2");
    act(() => useApp.setState({ datasets: [sheets[0]!] }));
    expect(result.current.chips("y")).toHaveLength(0);
    expect(result.current.datasetId).toBe("d1");
  });

  it("keeps a saved graph whose worksheet was never loaded, so the preview can say so", () => {
    useApp.setState({
      graphBuilderSeed: null,
      savedPlotSpecs: [{ id: "s1", name: "old", spec: { ...seed, zones: { ...seed.zones, y: [{ datasetId: "gone", channel: 0 }] } }, createdAt: "", modifiedAt: "" }],
    });
    const { result } = renderHook(() => useGraphBuilder());
    act(() => result.current.openSpec("s1"));
    expect(result.current.spec.zones.y).toHaveLength(1);
  });
});
