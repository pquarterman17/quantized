// Tools with their own column picks, and the figures drawn from the analysis view, say how many rows they left out.
// The figures count the sheet they are DRAWN from (cut to the plot's row window), so the number is the picture's own.

import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useFieldPlot } from "../fieldplot/useFieldPlot";
import MapGridPanel from "../mapgrid/MapGridPanel";
import MathExtrasPanel from "../mathextras/MathExtrasPanel";
import { usePlots2 } from "../plots2/usePlots2";
import { usePolarMap } from "../polarmap/usePolarMap";
import PivotDialog from "../sheetstructure/PivotDialog";

vi.mock("../ternary/auxFigurePreview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ternary/auxFigurePreview")>()),
  useFigurePreview: () => ({ url: null, loading: false, error: null }),
}));

const N = 20;
const sheet = (extra: Partial<Dataset> = {}): Dataset => ({
  id: "d", name: "run.csv", ...extra,
  data: {
    time: Array.from({ length: N }, (_, i) => i),
    values: Array.from({ length: N }, (_, i) => [i % 5, (i * 7) % 11, i / 3, 1 + i]),
    labels: ["a", "b", "c", "d"], units: ["", "", "", ""], metadata: {},
  },
});
// rows 2 and 3 excluded by hand; the filter keeps x >= 5, so rows 0, 1 and 4 are filtered out besides
const LEFT_OUT = { excludedRows: [2, 3], filter: [{ col: -1, kind: "range" as const, min: 5 }] };
const LINE = "Input: run.csv · 15 of 20 rows (2 excluded rows, 3 filtered-out rows)";
const load = (ds: Dataset, rowRange?: { from: number; to: number }) => useApp.setState({ datasets: [ds], activeId: ds.id, rowRange });

beforeEach(() => {
  cleanup();
  useApp.setState(useApp.getInitialState(), true);
});

describe("figures drawn from the analysis view", () => {
  const notices = {
    hexbin: () => renderHook(() => usePlots2("hexbin")).result.current.notice,
    field: () => renderHook(() => useFieldPlot()).result.current.notice,
    polar: () => renderHook(() => usePolarMap()).result.current.notice,
  };
  it.each(Object.entries(notices))("%s says what it left out", (_name, notice) => {
    load(sheet(LEFT_OUT));
    expect(notice()).toContain(`${LINE}.`);
  });
  it.each(Object.entries(notices))("%s counts inside the plot's row window", (_name, notice) => {
    load(sheet(LEFT_OUT), { from: 0, to: 9 }); // rows 0-9: 2 excluded, 3 filtered, 5 drawn
    expect(notice()).toContain("5 of 10 rows (2 excluded rows, 3 filtered-out rows).");
  });
  it.each(Object.entries(notices))("%s says nothing when every row is drawn", (_name, notice) => {
    load(sheet());
    expect(notice() ?? "").not.toContain("Input:");
  });
});

describe("tools with their own column picks", () => {
  it("Map gridding, Area, interpolation and solver and Pivot show the line", () => {
    load(sheet(LEFT_OUT));
    for (const ui of [<MapGridPanel key="g" />, <MathExtrasPanel key="m" />, <PivotDialog key="p" datasetId="d" onClose={() => {}} />]) {
      render(ui);
      expect(screen.getByLabelText("Rows read").textContent).toBe(LINE);
      cleanup();
    }
  });
});
