// Owner-routing item 1 (2026-07-09, "it's a bit confusing when I'm opening a
// plot vs workbook and then have to remember to toggle up"): "Plot
// selection"/"Add to plot" are plot-intent actions and must surface the Plot
// tab. The interesting case is when the worksheet's dataset is ALREADY the
// active plot dataset — plotCols's own `setActive` guard never fires then,
// so the fix has to force the tab directly (see plotCols's `wantTab` check).

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useWorksheetView } from "./useWorksheetView";

const ds: Dataset = {
  id: "d1",
  name: "run.dat",
  data: {
    time: [0, 1, 2],
    values: [
      [1, 10],
      [2, 20],
      [3, 30],
    ],
    labels: ["x", "y"],
    units: ["", ""],
    metadata: {},
  },
};

beforeEach(() => {
  useApp.setState({
    datasets: [ds],
    activeId: "d1", // already the active plot dataset
    stageTab: "worksheet",
    xKey: null,
    yKeys: null,
    graphBuilderOpen: false,
    graphBuilderSeed: null,
    originWorksheetSeed: null,
    selection: null,
    worksheetSelections: {}, // #14: isolate each test's per-window selections
  });
});

describe("useWorksheetView — Origin source selection (#50)", () => {
  it("consumes the one-shot exact-column seed into the local selection", () => {
    useApp.setState({ originWorksheetSeed: { datasetId: "d1", columns: [-1, 1] } });
    const { result } = renderHook(() => useWorksheetView(ds));
    expect([...result.current.selectedCols]).toEqual([-1, 1]);
    expect(useApp.getState().originWorksheetSeed).toBeNull();
  });

  it("does not consume a seed intended for another workbook", () => {
    useApp.setState({ originWorksheetSeed: { datasetId: "other", columns: [0] } });
    const { result } = renderHook(() => useWorksheetView(ds));
    expect(result.current.selectedCols.size).toBe(0);
    expect(useApp.getState().originWorksheetSeed?.datasetId).toBe("other");
  });
});

describe("useWorksheetView — plot-intent stage routing (item 1)", () => {
  it("plotSelection forces the Plot tab even when the dataset is already active (setActive never runs)", () => {
    const { result } = renderHook(() => useWorksheetView(ds));
    act(() => result.current.setColSelection([0]));
    act(() => result.current.plotSelection());
    expect(useApp.getState().stageTab).toBe("plot");
  });

  it("addSelectionToPlot forces the Plot tab too", () => {
    const { result } = renderHook(() => useWorksheetView(ds));
    act(() => result.current.setColSelection([0]));
    act(() => result.current.addSelectionToPlot());
    expect(useApp.getState().stageTab).toBe("plot");
  });

  it("plotSelection also rebinds + forces the Plot tab when the worksheet dataset ISN'T the active one", () => {
    useApp.setState({ activeId: "other", datasets: [ds, { ...ds, id: "other" }] });
    const { result } = renderHook(() => useWorksheetView(ds));
    act(() => result.current.setColSelection([0]));
    act(() => result.current.plotSelection());
    const s = useApp.getState();
    expect(s.activeId).toBe("d1");
    expect(s.stageTab).toBe("plot");
  });
});

describe("useWorksheetView — Open in Graph Builder (MAIN_PLAN #4)", () => {
  it("seeds the store with the selection's spec and opens the builder", () => {
    const { result } = renderHook(() => useWorksheetView(ds));
    act(() => result.current.setColSelection([0, 1]));
    act(() => result.current.openSelectionInGraphBuilder());
    const s = useApp.getState();
    expect(s.graphBuilderOpen).toBe(true);
    expect(s.graphBuilderSeed).toEqual({
      version: 1,
      zones: {
        x: { datasetId: "d1", channel: 0 },
        y: [{ datasetId: "d1", channel: 1 }],
        group: null,
        facet: null,
        yErr: [],
        xErr: null,
      },
      mark: "scatter",
    });
  });

  it("#8i: does NOT rebind the active dataset when the worksheet shows a non-active one", () => {
    useApp.setState({ activeId: "other", datasets: [ds, { ...ds, id: "other" }] });
    const { result } = renderHook(() => useWorksheetView(ds));
    act(() => result.current.openInGraphBuilder([1]));
    const s = useApp.getState();
    // Opening an overlay is not a plot intent: the plot/windows/view stay
    // put; the builder BINDS to the seed's dataset and its plot action lands
    // setActive when the user commits (see useGraphBuilder's #8i note).
    expect(s.activeId).toBe("other");
    expect(s.graphBuilderOpen).toBe(true);
    expect(s.graphBuilderSeed?.zones.y).toEqual([{ datasetId: "d1", channel: 1 }]);
  });

  it("an unplottable selection never opens the builder (status message instead)", () => {
    const { result } = renderHook(() => useWorksheetView(ds));
    act(() => result.current.openInGraphBuilder([-1])); // only the x/time column
    const s = useApp.getState();
    expect(s.graphBuilderOpen).toBe(false);
    expect(s.graphBuilderSeed).toBeNull();
    expect(s.status).toBe("nothing plottable in the selection");
  });

  it("row state is untouched by a handoff (the spec renders through rowstate.analysisData)", () => {
    useApp.setState({
      datasets: [{ ...ds, excludedRows: [1] }],
    });
    const withExclusion = useApp.getState().datasets[0];
    const { result } = renderHook(() => useWorksheetView(withExclusion));
    act(() => result.current.openInGraphBuilder([0, 1]));
    expect(useApp.getState().datasets[0].excludedRows).toEqual([1]);
  });
});

describe("useWorksheetView — per-column widths (MAIN_PLAN #3)", () => {
  it("setColWidth clamps into the sane range and stores per column", () => {
    const { result } = renderHook(() => useWorksheetView(ds));
    act(() => result.current.setColWidth(0, 240));
    act(() => result.current.setColWidth(1, 5)); // clamps up to the minimum
    expect(result.current.colWidths[0]).toBe(240);
    expect(result.current.colWidths[1]).toBeGreaterThan(5);
  });

  it("autofitCol derives a width from the column's rendered content", () => {
    const { result, rerender } = renderHook(({ d }) => useWorksheetView(d), { initialProps: { d: ds } });
    const before = useApp.getState().history.length;
    act(() => result.current.autofitCol(0));
    // The fitted width is saved with the sheet (Dataset.sheetView), as one undo step.
    const saved = useApp.getState().datasets[0].sheetView?.colWidths?.[0];
    expect(saved).toBeGreaterThan(0);
    expect(useApp.getState().history).toHaveLength(before + 1);
    rerender({ d: useApp.getState().datasets[0] });
    expect(result.current.colWidths[0]).toBe(saved);
  });

  it("a drag draft is dropped on a dataset switch; saved widths belong to their sheet", () => {
    const other = { ...ds, id: "d2" };
    useApp.setState({ datasets: [ds, other] });
    const { result, rerender } = renderHook(({ d }) => useWorksheetView(d), {
      initialProps: { d: ds },
    });
    act(() => result.current.setColWidth(0, 300));
    expect(result.current.colWidths[0]).toBe(300);
    rerender({ d: other });
    expect(result.current.colWidths).toEqual({});
  });
});

describe("useWorksheetView — window-scoped row selection (GUI_INTERACTION #14)", () => {
  it("two document windows on the SAME dataset select independently", () => {
    const a = renderHook(() => useWorksheetView(ds, "w1"));
    const b = renderHook(() => useWorksheetView(ds, "w2"));
    act(() => a.result.current.toggleRowSelected(0));
    act(() => b.result.current.toggleRowSelected(2));
    expect([...a.result.current.selected]).toEqual([0]);
    expect([...b.result.current.selected]).toEqual([2]);
    // Selecting more in `a` never touches `b`'s selection.
    act(() => a.result.current.toggleRowSelected(1));
    expect([...a.result.current.selected]).toEqual([0, 1]);
    expect([...b.result.current.selected]).toEqual([2]);
  });

  it("a document window's selection never touches the Stage tab's (no windowId) selection", () => {
    const stage = renderHook(() => useWorksheetView(ds));
    const doc = renderHook(() => useWorksheetView(ds, "w1"));
    act(() => doc.result.current.toggleRowSelected(0));
    expect([...doc.result.current.selected]).toEqual([0]);
    expect([...stage.result.current.selected]).toEqual([]);
    expect(useApp.getState().selection).toBeNull(); // the legacy singleton is untouched
  });

  it("plotLinked is true for the Stage tab showing the active dataset, false for a document window", () => {
    const stage = renderHook(() => useWorksheetView(ds));
    const doc = renderHook(() => useWorksheetView(ds, "w1"));
    expect(stage.result.current.plotLinked).toBe(true);
    expect(doc.result.current.plotLinked).toBe(false);
  });

  it("plotLinked is false for the Stage tab when it shows a non-active dataset (item 15 worksheetId override)", () => {
    const other = { ...ds, id: "d2" };
    useApp.setState({ datasets: [ds, other], activeId: "d2" }); // active plot is d2
    const stage = renderHook(() => useWorksheetView(ds)); // Stage tab showing d1 via worksheetId override
    expect(stage.result.current.plotLinked).toBe(false);
  });

  it("an unlinked worksheet's own row selection stays live (not swallowed by the plotLinked gate)", () => {
    const other = { ...ds, id: "d2" };
    useApp.setState({ datasets: [ds, other], activeId: "d2" });
    const stage = renderHook(() => useWorksheetView(ds));
    act(() => stage.result.current.toggleRowSelected(1));
    expect([...stage.result.current.selected]).toEqual([1]);
  });

  it("plotted-column emphasis (xKey/yKeys) is gated to null for an unlinked worksheet window", () => {
    // The focused plot shows d2's axes; a worksheet window bound to d1 must
    // never echo them as if they were ITS OWN plotted columns.
    const other = { ...ds, id: "d2" };
    useApp.setState({ datasets: [ds, other], activeId: "d2", xKey: 0, yKeys: [1] });
    const { result } = renderHook(() => useWorksheetView(ds, "w1"));
    expect(result.current.xKey).toBeNull();
    expect(result.current.yKeys).toBeNull();
  });

  it("setXKey on an unlinked worksheet claims the focused plot for its dataset first, then sets it", () => {
    const other = { ...ds, id: "d2" };
    useApp.setState({ datasets: [ds, other], activeId: "d2", stageTab: "plot" });
    const { result } = renderHook(() => useWorksheetView(ds, "w1")); // bound to d1, plot shows d2
    act(() => result.current.setXKey(1));
    const s = useApp.getState();
    expect(s.activeId).toBe("d1"); // claimed
    expect(s.xKey).toBe(1);
  });

  it("closing a document window's selection (clearWorksheetRowSelection) is reflected live in the hook", () => {
    const { result } = renderHook(() => useWorksheetView(ds, "w1"));
    act(() => result.current.toggleRowSelected(0));
    expect([...result.current.selected]).toEqual([0]);
    act(() => useApp.getState().clearWorksheetRowSelection("w1"));
    expect([...result.current.selected]).toEqual([]);
  });
});

// BUG-006 site 9: a still-pending Origin book pairs a ~200-row min/max-DECIMATED
// preview in `.time`/`.values` with the FULL book's `.metadata`, so its text
// sidecars carry one cell per REAL row. Rendering them would put row r's text
// beside a completely unrelated row's numbers — and drive the grid's row count
// to the full length, showing thousands of rows whose numbers don't exist yet.
// `pendingGuard` already refuses extract/copy for this exact reason.
describe("text columns are suppressed while a book's full data is still pending", () => {
  const previewRows = 3;
  const fullRows = 12;
  const pendingBook: Dataset = {
    id: "p1",
    name: "book.opj",
    data: {
      time: Array.from({ length: previewRows }, (_, i) => i * 4), // decimated sample
      values: Array.from({ length: previewRows }, (_, i) => [i]),
      labels: ["Y"],
      units: [""],
      // FULL-length sidecar: one cell per real row, not per preview row.
      metadata: { origin_text_columns: { Op: Array.from({ length: fullRows }, (_, i) => `o${i}`) } },
    },
    // EXPLICITLY sampled. Left undefined, this test would have passed on the
    // fail-closed default instead of the path it claims to exercise.
    pending: { bookId: "b1", rows: fullRows, cols: 1, previewSampled: true } as unknown as Dataset["pending"],
  };

  const seed = (d: Dataset) => {
    useApp.setState({ datasets: [d], activeId: d.id, stageTab: "worksheet" } as unknown as Parameters<typeof useApp.setState>[0]);
  };

  it("renders no text columns, and no phantom rows, while pending AND decimated", () => {
    seed(pendingBook);
    const { result } = renderHook(() => useWorksheetView(pendingBook));
    expect(result.current.textCols).toEqual([]);
    // The row count stays the preview's, not the full book's 12 — the phantom
    // rows came from `textRowCount` feeding `max(time.length, textRowCount)`.
    expect(result.current.filtered).toHaveLength(previewRows);
  });

  it("renders them again once the full data has landed", () => {
    // Same dataset with `pending` cleared and full-length numbers, which is what
    // `installBookData` swaps in (data and metadata together).
    const resolved: Dataset = {
      ...pendingBook,
      pending: undefined,
      data: {
        ...pendingBook.data,
        time: Array.from({ length: fullRows }, (_, i) => i),
        values: Array.from({ length: fullRows }, (_, i) => [i]),
      },
    };
    seed(resolved);
    const { result } = renderHook(() => useWorksheetView(resolved));
    expect(result.current.textCols).toHaveLength(1);
    expect(result.current.textCols[0].rows).toHaveLength(fullRows);
  });
});

// Review round 2 of site 9: the first condition was `ds.pending` alone, which
// over-suppressed badly. `decimate_datastruct` returns its input UNCHANGED when
// the book has <= 200 rows or no channels, so for a small book — and for EVERY
// text-only book — the "preview" is the full data and its sidecars are exactly
// aligned. Blanking those cost the user the whole worksheet.
describe("a pending book whose preview is NOT decimated still shows its text", () => {
  // These fixtures carry `previewSampled` — the BACKEND's own answer. The
  // row-count proxy tried before it (`pending.rows > data.time.length`) was
  // refuted in round 3: the backend runs `_trim_trailing_padding` BEFORE its
  // `n <= target_points` early return, so a merely padding-trimmed preview is
  // shorter than `pending.rows` while still being a strict PREFIX whose cells
  // line up. That trim is corpus-attested (Book15: 19 of 180 rows), so the proxy
  // blanked ordinary books — the regression it had been written to remove.
  // THREE counts, deliberately separate — conflating them is what made the first
  // version of this fixture wrong: `numericRows` is what the preview holds,
  // `pending.rows` is the backend's own numeric count for the full book, and
  // `textCells` is the sidecar length, which for a text-only book exceeds BOTH.
  const pendingButComplete = (numericRows: number, textCells: number, labels: string[]) => ({
    id: "p2",
    name: "small.opj",
    data: {
      time: Array.from({ length: numericRows }, (_, i) => i),
      values: Array.from({ length: numericRows }, (_, i) => labels.map(() => i)),
      labels,
      units: labels.map(() => ""),
      metadata: { origin_text_columns: { Op: Array.from({ length: textCells }, (_, i) => `o${i}`) } },
    },
    pending: { bookId: "b2", rows: numericRows, cols: labels.length, previewSampled: false },
  }) as unknown as Dataset;

  it("a PADDING-TRIMMED preview keeps its columns — the row-count proxy blanked it", () => {
    // The round-3 HIGH, in its corpus shape: a 180-row book with 19 over-allocated
    // trailing rows previews as 161 ALIGNED prefix rows, while `pending.rows` is
    // the pre-trim 180. `180 > 161` was true, so the proxy hid text that lined up
    // perfectly — and permanently, on a failed fetch.
    const ds = pendingButComplete(161, 180, ["Y"]);
    (ds.pending as unknown as { rows: number }).rows = 180;
    useApp.setState({ datasets: [ds], activeId: ds.id, stageTab: "worksheet" } as unknown as Parameters<typeof useApp.setState>[0]);
    const { result } = renderHook(() => useWorksheetView(ds));
    expect(result.current.textCols).toHaveLength(1);
  });

  it("an UNKNOWN previewSampled fails CLOSED — a .dwk predating the field", () => {
    // `parsePending` applies the same `!== false` rule on load. Defaulting the
    // other way is a silent misalignment: the old proxy read a missing/0 `rows` as
    // `0 > 200` = false and rendered the very bug it was written to prevent.
    const ds = pendingButComplete(200, 5000, ["Y"]);
    delete (ds.pending as unknown as { previewSampled?: boolean }).previewSampled;
    useApp.setState({ datasets: [ds], activeId: ds.id, stageTab: "worksheet" } as unknown as Parameters<typeof useApp.setState>[0]);
    const { result } = renderHook(() => useWorksheetView(ds));
    expect(result.current.textCols).toEqual([]);
  });

  it("a small book (rows <= target_points, so no decimation) keeps its columns", () => {
    const ds = pendingButComplete(5, 5, ["Y"]); // 5 numeric rows, preview == full
    useApp.setState({ datasets: [ds], activeId: ds.id, stageTab: "worksheet" } as unknown as Parameters<typeof useApp.setState>[0]);
    const { result } = renderHook(() => useWorksheetView(ds));
    expect(result.current.textCols).toHaveLength(1);
    expect(result.current.textCols[0].rows).toHaveLength(5);
  });

  it("a TEXT-ONLY book is not blanked — its text columns ARE the grid", () => {
    // `decimate_datastruct` returns early on `n_channels === 0`, so this book's
    // preview is its full data. Under `ds.pending` alone the worksheet rendered
    // COMPLETELY EMPTY, and permanently so when the fetch failed
    // (`installBookData`'s catch leaves `pending` set).
    const ds = pendingButComplete(0, 4, []); // n_points 0, but four TEXT rows
    useApp.setState({ datasets: [ds], activeId: ds.id, stageTab: "worksheet" } as unknown as Parameters<typeof useApp.setState>[0]);
    const { result } = renderHook(() => useWorksheetView(ds));
    expect(result.current.textCols).toHaveLength(1);
    expect(result.current.filtered).toHaveLength(4); // the text rows are the grid
  });
});
