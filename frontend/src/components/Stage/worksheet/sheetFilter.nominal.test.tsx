// The production path of a nominal-by-inference column (a temperature of 100 / 200 / 300 K, 24 rows): "T >= 200" typed in the real bar,
// moved to plots and fits, then read by `droppedRows`, the plot payload and the fit's kept rows; and the grid beside it (view only).
import { renderHook, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { channelModelingType } from "../../../lib/modeling";
import { activeRowIndices, droppedRows } from "../../../lib/rowstate";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { usePlotPayload, type PlotPayloadParams } from "../usePlotPayload";
import Worksheet from "../Worksheet";
import { addCondition } from "./filterBarTestkit";
import { visibleWorksheetRows } from "./worksheetRows";

vi.mock("../../../lib/plotdata", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../lib/plotdata")>();
  return {
    ...actual,
    fetchPlot: async (ds: Parameters<typeof actual.buildColumns>[0], _y: boolean, _x: boolean, yKeys: number[] | null, y2Keys: number[] | null, xKey: number | null) =>
      actual.buildColumns(ds, y2Keys, xKey, yKeys),
  };
});

const N = 24;
const sheet: Dataset = {
  id: "d1", name: "temps.csv",
  data: {
    time: Array.from({ length: N }, (_, i) => i),
    values: Array.from({ length: N }, (_, i) => [[100, 200, 300][i % 3], i]),
    labels: ["T", "y"], units: ["K", ""], metadata: {},
  },
};
const ds = () => useApp.getState().datasets[0];
const params = (active: Dataset): PlotPayloadParams => ({
  active, yScale: "linear", xScale: "linear", xKey: null, yKeys: [0], groupKey: null, y2Keys: null, seriesOrder: null,
  seriesStyles: {}, seriesLabels: {}, errKeys: {}, hiddenChannels: [], waterfall: 0, excludedDisplay: "hide",
  fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null, xLim: null,
});

beforeEach(() => {
  useApp.setState({ datasets: [sheet], activeId: "d1", worksheetId: null, status: "", selection: null, history: [], future: [] });
});

describe("T >= 200 on a column the app reads as nominal", () => {
  it("the column is nominal, as the review found", () => expect(channelModelingType(sheet, 0)).toBe("nominal"));

  it("through the bar, 'plots and fits': saved as a condition, and plots, fits and statistics read the same rows the chip shows", async () => {
    render(<Worksheet />);
    addCondition("0", "200", ">=", "saved");
    expect(ds().filter).toEqual([{ col: 0, kind: "cond", op: "ge", a: 200 }]);
    expect(screen.queryByText(/not used/)).toBeNull();
    expect(screen.getByText(/Plots, fits and statistics use 16 of 24 rows/)).toBeInTheDocument();
    const dropped = [...droppedRows(ds())];
    expect(dropped).toHaveLength(8);
    expect(dropped.every((r) => r % 3 === 0)).toBe(true); // the 100 K rows
    expect(activeRowIndices(N, droppedRows(ds()))).toHaveLength(16); // the rows a fit reads
    const { result } = renderHook(() => usePlotPayload(params(ds())));
    await waitFor(() => expect(result.current.displayPayload).not.toBeNull());
    const col = result.current.displayPayload!.data[1] as (number | null)[];
    expect(col.flatMap((v, r) => (v == null ? [] : [r]))).toEqual(Array.from({ length: N }, (_, r) => r).filter((r) => r % 3 !== 0)); // drawn rows
  });

  it("view only: the grid hides the same rows, and plots and fits keep all 24", () => {
    render(<Worksheet />);
    addCondition("0", "200", ">=", "view");
    expect(droppedRows(ds()).size).toBe(0);
    expect(screen.getByText(/the grid shows 16 \(view only/)).toBeInTheDocument();
  });

  it("a range left on the column (the type changed later) is flagged on its chip, in the bar, with what to do", () => {
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, filter: [{ col: 0, kind: "range" as const, min: 200 }] })) }));
    render(<Worksheet />);
    expect(screen.getByText(/not used: the column is a category or nominal column now/)).toBeInTheDocument();
    expect(droppedRows(ds()).size).toBe(0);
  });
});

describe("rows beyond the numbers", () => {
  it("a grid longer than the numbers (a longer text column) hides the extra rows under a number test, as the old bar did", () => {
    const longer: Dataset = { ...sheet, data: { ...sheet.data, metadata: { text_columns: { note: Array.from({ length: N + 3 }, (_, i) => `n${i}`) } } } };
    const all = visibleWorksheetRows(longer, []);
    expect(all).toHaveLength(N + 3);
    const rows = visibleWorksheetRows(longer, [{ col: 0, kind: "cond", op: "ge", a: 200 }]);
    expect(rows.every((r) => r < N)).toBe(true);
    expect(rows).toHaveLength(16);
    expect(visibleWorksheetRows(longer, [{ col: 0, kind: "cond", op: "empty" }])).toEqual([N, N + 1, N + 2]); // the extra rows are blank cells
  });
});
