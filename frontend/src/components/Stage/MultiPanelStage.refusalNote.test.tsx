// Pass 17 C1 (#1258): the "text symbols are not drawn" note of a refused facet grid sits in a strip RESERVED under
// the grid (nothing under it, nothing over a panel title or the floating tools), and every window whose grid is
// refused shows it, the focused one and a background one alike (one predicate: `facetGridRefusal`).

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadMarks } from "../../lib/marksLoader";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset, SeriesStyle } from "../../lib/types";
import { useActiveDataset, useApp } from "../../store/useApp";
import BackgroundPlotWindow from "../windows/BackgroundPlotWindow";
import RealMultiPanelStage from "./MultiPanelStage";
import { NOTE_STRIP, facetGridRefusal, withNoteStrip } from "./FacetRefusalNote";
import { useEffectiveComposition } from "./useEffectiveComposition";

function MultiPanelStage() {
  const active = useActiveDataset();
  return <RealMultiPanelStage composition={useEffectiveComposition(active)} />;
}

const { created, MockUPlot } = vi.hoisted(() => {
  const created: unknown[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(opts: unknown) { created.push(opts); }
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
  id: "rn", name: "refusal note", excludedRows: [1],
  data: { time, values: time.map((r) => [r % 3, [0, 0, 0, 1, 1, 1][r], 10 + r]), labels: ["x", "g", "y"], units: ["", "", ""], metadata: {} },
};
const TEXT: SeriesStyle = { markerText: "A", markerTextFrom: "letters", markerTextSize: 12, marker: true };
const REASON = "Text symbols are not drawn on a facet grid that greys excluded rows.";

beforeAll(async () => { await loadMarks(); });
beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useApp.setState({
    datasets: [DS], activeId: "rn", xKey: 0, yKeys: [2], y2Keys: null, seriesOrder: null, stackMode: true,
    composition: null, facetKey: null, groupKey: null, seriesLabels: {}, seriesStyles: { 2: TEXT }, hiddenChannels: [],
    plotTemplate: "screen", defaultLineWidth: 1.5, defaultTrace: "Line",
  });
  useApp.getState().setPref("excludedDisplay", "grey");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useApp.setState({ facetKey: null, composition: null, groupKey: null, seriesStyles: {} });
  useApp.getState().setPref("excludedDisplay", "hide");
});

describe("the refused-grid note", () => {
  it("withNoteStrip reserves the strip only while a note shows", () => {
    expect(withNoteStrip({ inset: 8 }, null)).toEqual({ inset: 8 });
    expect(withNoteStrip({ inset: 8 }, "x")).toEqual({ inset: 8, bottom: 8 + NOTE_STRIP });
    expect(facetGridRefusal(null, { split: true, grey: true }, { 2: TEXT })).toEqual({ refusal: null, note: null });
  });

  it("focused window: the note sits bottom-right in the reserved strip, never at the top", async () => {
    useApp.getState().facetByColumn("rn", 1);
    const { container } = render(<MultiPanelStage />);
    const note = await screen.findByRole("status");
    expect(note).toHaveTextContent(REASON);
    const chip = note.parentElement as HTMLElement;
    expect(chip.style.top).toBe(""); // the old inline top: 8 sat on the panel titles
    expect(chip.style.right).toBe("8px");
    const host = container.querySelector(".qzk-stage > div") as HTMLElement;
    expect(host.style.bottom).toBe(`${8 + NOTE_STRIP}px`); // the grid ends above the strip
  });

  it("a BACKGROUND window whose grid is refused shows the same note", async () => {
    const view = { ...defaultPlotView(), stackMode: true, xKey: 0, yKeys: [2], facetKey: 1, seriesStyles: { 2: TEXT } };
    const { container } = render(<BackgroundPlotWindow dataset={DS} view={view} />);
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(2));
    expect(await screen.findByRole("status")).toHaveTextContent(REASON);
    expect((container.querySelector("div[style*='absolute']") as HTMLElement).style.bottom).toBe(`${8 + NOTE_STRIP}px`);
  });

  it("a background grid that is NOT refused shows no note and reserves nothing", async () => {
    useApp.getState().setPref("excludedDisplay", "hide");
    const view = { ...defaultPlotView(), stackMode: true, xKey: 0, yKeys: [2], facetKey: 1, seriesStyles: { 2: TEXT } };
    render(<BackgroundPlotWindow dataset={DS} view={view} />);
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(2));
    expect(screen.queryByRole("status")).toBeNull();
  });
});
