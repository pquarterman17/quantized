// Plan item 24, pass 16 W1: per-point text symbols on a facet grid that GREYS excluded rows (or is split) are
// REFUSED by one predicate (`lib/facetTextRefusal`), on screen (this file renders the real `MultiPanelStage` over a
// recording uPlot) and in the export request (`buildFigureSpecFromDocument` with the greying transform). The refused
// grid draws the series' plain marker on both sides, never one literal letter on every point, and says why on the grid.

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { withExcludedGhosts } from "../../lib/excludedRowsExport";
import { createFigureDocument } from "../../lib/figureDocument";
import { buildFigureSpecFromDocument } from "../../lib/figureSpec";
import { facetTextRefusal } from "../../lib/facetTextRefusal";
import { loadMarks } from "../../lib/marksLoader";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset, SeriesStyle } from "../../lib/types";
import { useActiveDataset, useApp } from "../../store/useApp";
import RealMultiPanelStage from "./MultiPanelStage";
import { useEffectiveComposition } from "./useEffectiveComposition";

function MultiPanelStage() {
  const active = useActiveDataset();
  return <RealMultiPanelStage composition={useEffectiveComposition(active)} />;
}

type Cols = readonly (readonly (number | null)[])[];
interface Created { opts: { plugins?: unknown[]; series: { label?: string; points?: { show?: boolean } }[] }; data: Cols }
const { created, MockUPlot } = vi.hoisted(() => {
  const created: Created[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(opts: Created["opts"], data: Cols) { created.push({ opts, data }); }
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
  }
  return { created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));
class MockResizeObserver { observe(): void {} disconnect(): void {} }

const time = [0, 1, 2, 3, 4, 5];
const DS: Dataset = {
  id: "ft", name: "facet text", excludedRows: [1],
  data: { time, values: time.map((r) => [r % 3, [0, 0, 0, 1, 1, 1][r], 10 + r]), labels: ["x", "g", "y"], units: ["", "", ""], metadata: {} },
};
const TEXT: SeriesStyle = { markerText: "A", markerTextFrom: "letters", markerTextSize: 12, marker: true };
const LITERAL: SeriesStyle = { markerText: "Q", marker: true };
const OPTS = { fmt: "svg", style: "default", dpi: 100, title: "", xLabel: "", yLabel: "" };

beforeAll(async () => { await loadMarks(); });
beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useApp.setState({
    datasets: [DS], activeId: "ft", xKey: 0, yKeys: [2], y2Keys: null, seriesOrder: null, stackMode: true,
    composition: null, facetKey: null, groupKey: null, seriesLabels: {}, seriesStyles: { 2: TEXT }, hiddenChannels: [],
    plotTemplate: "screen", defaultLineWidth: 1.5, defaultTrace: "Line",
  });
});
afterEach(() => {
  cleanup(); // unmount while the stubs still stand: a late lazy chunk re-renders what is mounted
  vi.unstubAllGlobals();
  useApp.setState({ facetKey: null, composition: null, groupKey: null, seriesStyles: {} });
  useApp.getState().setPref("excludedDisplay", "hide");
});

const grid = () => created.slice(-2);
const wireStyles = (grey: boolean, style: SeriesStyle = TEXT, ds: Dataset = DS) => {
  const view = { ...defaultPlotView(), xKey: 0, yKeys: [2], facetKey: 1, seriesStyles: { 2: style } };
  const doc = createFigureDocument({ id: "w", name: "w", datasetId: "ft", view, facetKey: 1, mark: "line" });
  const request = buildFigureSpecFromDocument(doc, ds, "ft", { ...OPTS, ...(grey ? { greyExcluded: withExcludedGhosts } : {}) });
  return request.facets!.flatMap((f) => f.series.map((s) => s.style as Record<string, unknown> | null | undefined));
};
const TEXT_KEYS = ["marker_text", "marker_text_from", "marker_text_size", "marker_texts"];

describe("text symbols on a facet grid that greys excluded rows", () => {
  it("is one predicate, with the same inputs on the screen and the export", () => {
    expect(facetTextRefusal({ split: false, grey: false })).toBeNull();
    expect(facetTextRefusal({ split: false, grey: true })).toMatch(/greys excluded rows/);
    expect(facetTextRefusal({ split: true, grey: false })).toMatch(/split by a group/);
  });

  it("control: with excluded rows hidden both sides draw the per-point texts", async () => {
    useApp.getState().setPref("excludedDisplay", "hide");
    useApp.getState().facetByColumn("ft", 1);
    render(<MultiPanelStage />);
    await waitFor(() => expect(grid().every((c) => c.opts.series[1]?.points?.show === false)).toBe(true)); // the text replaces the glyph
    expect(grid()).toHaveLength(2);
    expect(screen.queryByText(/Text symbols are not drawn/)).toBeNull();
    const styles = wireStyles(false);
    expect(styles.every((s) => Array.isArray(s?.marker_texts))).toBe(true);
  });

  it("greyed: the screen draws plain markers and says why; the export sends no text fields", async () => {
    useApp.getState().setPref("excludedDisplay", "grey");
    useApp.getState().facetByColumn("ft", 1);
    render(<MultiPanelStage />);
    await waitFor(() => expect(grid()).toHaveLength(2));
    expect(grid().every((c) => c.opts.series[1]?.points?.show !== false)).toBe(true); // the glyph is drawn, no text replaces it
    expect(await screen.findByRole("status")).toHaveTextContent("Text symbols are not drawn on a facet grid that greys excluded rows.");
    const styles = wireStyles(true);
    expect(styles).toHaveLength(2);
    for (const s of styles) {
      for (const k of TEXT_KEYS) expect(s ?? {}).not.toHaveProperty(k);
      expect(s).toHaveProperty("marker"); // the plain marker still rides
    }
  });

  it("grey mode with NO excluded rows greys nothing: texts are drawn and sent", async () => {
    const clean: Dataset = { ...DS, excludedRows: undefined };
    useApp.setState({ datasets: [clean] });
    useApp.getState().setPref("excludedDisplay", "grey");
    useApp.getState().facetByColumn("ft", 1);
    render(<MultiPanelStage />);
    await waitFor(() => expect(grid().every((c) => c.opts.series[1]?.points?.show === false)).toBe(true));
    expect(screen.queryByText(/Text symbols are not drawn/)).toBeNull();
    expect(wireStyles(true, TEXT, clean).every((s) => Array.isArray(s?.marker_texts))).toBe(true);
  });

  it("a literal-only symbol is never refused: drawn on screen and sent, on a greyed grid", async () => {
    useApp.setState({ seriesStyles: { 2: LITERAL } });
    useApp.getState().setPref("excludedDisplay", "grey");
    useApp.getState().facetByColumn("ft", 1);
    render(<MultiPanelStage />);
    await waitFor(() => expect(grid()).toHaveLength(2));
    await waitFor(() => expect(grid().every((c) => c.opts.series[1]?.points?.show === false)).toBe(true));
    expect(screen.queryByText(/Text symbols are not drawn/)).toBeNull();
    expect(wireStyles(true, LITERAL).every((s) => s?.marker_text === "Q")).toBe(true);
  });
});
