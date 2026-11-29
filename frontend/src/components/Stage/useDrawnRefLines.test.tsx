// Curve Fit's two fit-range edge lines are screen only: the plot draws them beside the user's own
// reference lines while the window is open, and nothing that exports (the figure overrides behind
// SVG / PDF / PNG) or saves reads them.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { liveFigureView } from "../../lib/figureSpec";
import { viewOverrides } from "../../lib/figureViewOverrides";
import type { Dataset } from "../../lib/types";
import { focusRangeTool, releaseRangeTool, resetRangeEdges, setRangeEdges } from "../workshops/analysisselection/rangeEdgeLines";
import { useApp } from "../../store/useApp";
import { useDrawnRefLines } from "./useStageOverlays";

const DS: Dataset = { id: "d1", name: "a", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["y"], units: [""], metadata: {} } };

beforeEach(() => {
  resetRangeEdges();
  useApp.setState({ datasets: [DS], activeId: "d1", refLines: [{ id: "mine", axis: "x", value: 1 }] });
});

describe("fit-range edge lines", () => {
  it("are drawn on the plot of their own dataset, next to the user's lines", () => {
    const { result, rerender } = renderHook(({ id }) => useDrawnRefLines(useApp.getState().refLines, id), { initialProps: { id: "d1" as string | null } });
    expect(result.current.map((l) => l.id)).toEqual(["mine"]);
    act(() => setRangeEdges("curvefit", "d1", [0.5, 1.5]));
    expect(result.current.map((l) => l.value)).toEqual([1, 0.5, 1.5]);
    rerender({ id: "other" });
    expect(result.current.map((l) => l.id)).toEqual(["mine"]);
  });

  it("show only the focused tool's lines", () => {
    const { result } = renderHook(() => useDrawnRefLines<{ id: string; value?: number }>([], "d1"));
    act(() => {
      setRangeEdges("curvefit", "d1", [1, 2]);
      setRangeEdges("peaks", "d1", [5, 6]);
      focusRangeTool("curvefit");
    });
    expect(result.current.map((l) => l.value)).toEqual([1, 2]);
    act(() => focusRangeTool("peaks"));
    expect(result.current.map((l) => l.value)).toEqual([5, 6]);
    act(() => releaseRangeTool("peaks")); // the focused window closes: focus falls to the other
    expect(result.current.map((l) => l.value)).toEqual([1, 2]);
  });

  it("never reach the export overrides or the store", () => {
    setRangeEdges("curvefit", "d1", [0.5, 1.5]);
    const view = liveFigureView({ ...useApp.getState(), activeId: "d1" }, DS);
    const overrides = viewOverrides(view);
    expect(overrides?.ref_lines).toEqual([{ axis: "x", value: 1 }]); // only the user's own line
    expect(JSON.stringify(overrides)).not.toContain("fit-range");
    expect(useApp.getState().refLines.map((l) => l.id)).toEqual(["mine"]);
  });
});
