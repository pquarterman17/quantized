// Pass 19 U2: Break at gaps decides its gaps from the rows the plot DRAWS, the same rule in both orders and on both sides.
// Grey mode (the default) draws excluded rows, so a segment of excluded rows is still a panel, as in the export
// (`figure_break_range.py`); hide mode draws none of them, so excluding a whole segment leaves nothing to break. Whether the
// break is made first or the rows are excluded first, the answer is the same.
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { breakPanelsOf } from "../lib/composition";
import { buildStageFigureSpec } from "../lib/figureSpecStage";
import { withExcludedGhosts } from "../lib/excludedRowsExport";
import { useEffectiveComposition } from "../components/Stage/useEffectiveComposition";
import type { Dataset } from "../lib/types";
import { useActiveDataset, useApp } from "./useApp";
import { useToasts } from "./toasts";

/** x = 1..10 and 51..60: one wide gap after row 9. */
const xs = [...Array.from({ length: 10 }, (_v, i) => i + 1), ...Array.from({ length: 10 }, (_v, i) => i + 51)];
const SECOND = Array.from({ length: 10 }, (_v, i) => i + 10);
const sheet = (excludedRows: number[] = []): Dataset => ({
  id: "d1", name: "two segments", excludedRows,
  data: { time: xs, values: xs.map((x) => [x * 2]), labels: ["y"], units: [""], metadata: {} },
});
const reset = (display: "grey" | "hide", excludedRows: number[] = []) => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [sheet(excludedRows)], activeId: "d1", xKey: null, yKeys: [0], excludedDisplay: display, history: [], future: [] });
  useToasts.setState({ toasts: [] });
};
const exclude = (rows: number[]) => useApp.setState({ datasets: [sheet(rows)] });
const toasts = () => useToasts.getState().toasts.map((t) => t.msg);
const panels = () => {
  const { result } = renderHook(() => useEffectiveComposition(useActiveDataset()));
  return breakPanelsOf(result.current)?.length ?? 0;
};
const exported = () => {
  const spec = buildStageFigureSpec(useApp.getState, useApp.getState().datasets[0], "break", {
    fmt: "svg", style: "default", dpi: 100, title: "", xLabel: "", yLabel: "",
    ...(useApp.getState().excludedDisplay === "grey" ? { greyExcluded: withExcludedGhosts } : {}),
  });
  return (spec.overrides as { x_breaks?: number[][] } | undefined)?.x_breaks ?? null;
};

describe("Break at gaps over a whole excluded segment (pass 19 U2)", () => {
  beforeEach(() => reset("grey"));

  it("grey, break first then exclude: the break stays, on screen and in the export", () => {
    useApp.getState().breakAtGaps("d1");
    expect(panels()).toBe(2);
    exclude(SECOND);
    expect(panels()).toBe(2);
    expect(exported()).toEqual([[10, 51]]);
  });

  it("grey, exclude first then break: the same break, no toast", () => {
    reset("grey", SECOND);
    useApp.getState().breakAtGaps("d1");
    expect(toasts()).toEqual([]);
    expect(panels()).toBe(2);
    expect(exported()).toEqual([[10, 51]]);
  });

  it("hide, break first then exclude: nothing drawn on the right, so the break goes (screen and export)", () => {
    reset("hide");
    useApp.getState().breakAtGaps("d1");
    expect(panels()).toBe(2);
    exclude(SECOND);
    expect(panels()).toBe(0);
    expect(exported()).toBeNull();
  });

  it("hide, exclude first then break: the same answer, a toast", () => {
    reset("hide", SECOND);
    useApp.getState().breakAtGaps("d1");
    expect(toasts()).toEqual(["no large x-gaps found to break at"]);
    expect(panels()).toBe(0);
  });
});
