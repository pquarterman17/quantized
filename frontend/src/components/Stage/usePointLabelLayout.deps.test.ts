// The label layout reads the rows dropped by the data filter, and a column's type decides which filter entries apply.

import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { usePointLabelLayout } from "./usePointLabelLayout";

const initial = useApp.getState();
afterEach(() => useApp.setState({ pointLabels: initial.pointLabels }));

describe("usePointLabelLayout", () => {
  it("lays the labels out again when a column type change releases filtered rows", async () => {
    useApp.setState({ pointLabels: { mode: "all", key: 1 } as never });
    const ds: Dataset = {
      id: "d",
      name: "d",
      data: { time: [0, 1, 2, 3], values: [[0, 7], [1, 7], [2, 7], [3, 7]], labels: ["a", "tag"], units: ["", ""], metadata: {} },
      channelTypes: { 0: "continuous" },
      filter: [{ col: 0, kind: "range", min: 2, max: 9 }],
    };
    const { result, rerender } = renderHook(({ d }) => usePointLabelLayout(d, null, undefined), { initialProps: { d: ds } });
    await waitFor(() => expect(result.current.points).toHaveLength(2), { timeout: 8000 });
    rerender({ d: { ...ds, channelTypes: { 0: "nominal" } } });
    expect(result.current.points).toHaveLength(4);
  });
});
