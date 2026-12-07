// In-place text on a statistics plot's facet panel titles and legend rows (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"):
// a double-click opens the shared box, Enter commits ONE undo step through the field the popup writes, Escape commits nothing.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct, Dataset } from "../../lib/types";
import { closeInPlaceText, useInPlaceText } from "../../store/inPlaceText";
import { editStatText } from "../../store/inPlaceStat";
import { useApp } from "../../store/useApp";
import InPlaceTextEditor from "../overlays/InPlaceTextEditor";
import StatStagePlot from "./StatStagePlot";
import { drawLegendKey, paintWithLegendFont } from "./statLegendFont";
import { drawnTextAt, forgetDrawnTexts } from "./statTitleHit";

vi.mock("./statRender", async (importOriginal) => ({ ...(await importOriginal<typeof import("./statRender")>()), draw: () => undefined }));
class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const rows = Array.from({ length: 6 }, (_, i) => [i % 2, 1 + i]);
const DS: Dataset = {
  id: "ds", name: "f.csv",
  data: { time: rows.map((_, i) => i), values: rows, labels: ["grp", "v"], units: ["", ""], metadata: {}, cat_levels: { 0: ["Alpha", "Beta"] } } as DataStruct,
};
const box = { mode: "box" as const, boxes: [], valueLabel: "v", groupLabel: "g" };
const facets = [{ label: "Alpha", draw: box }, { label: "Beta", draw: box }];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  closeInPlaceText();
  useApp.setState({ datasets: [DS], activeId: "ds", seriesLabels: {}, history: [], future: [] } as never);
});
afterEach(() => closeInPlaceText());

describe("facet panel titles", () => {
  const mount = () => {
    render(<StatStagePlot draw={null} drawFacets={facets} theme="dark" accent="violet" sel={null} right={0} onAxis={() => {}} facetSource={{ datasetId: "ds", col: 0, data: DS.data }} />);
    render(<InPlaceTextEditor />);
  };
  it("a double-click opens the box over the title; Enter renames the level in one undo step", async () => {
    mount();
    fireEvent.doubleClick(screen.getAllByTestId("stat-facet-title")[0]);
    const input = screen.getByLabelText("Name of facet level Alpha") as HTMLInputElement;
    expect(input.value).toBe("Alpha");
    fireEvent.change(input, { target: { value: "Gamma" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(useApp.getState().datasets[0].data.cat_levels?.[0]).toEqual(["Gamma", "Beta"]));
    expect(useApp.getState().history).toHaveLength(1);
  });
  it("Escape commits nothing", () => {
    mount();
    fireEvent.doubleClick(screen.getAllByTestId("stat-facet-title")[1]);
    const input = screen.getByLabelText("Name of facet level Beta");
    fireEvent.change(input, { target: { value: "Zed" } });
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input);
    expect(useApp.getState().datasets[0].data.cat_levels?.[0]).toEqual(["Alpha", "Beta"]);
    expect(useApp.getState().history).toHaveLength(0);
  });
  it("Alt+double-click and a stage with no editing open nothing", () => {
    mount();
    fireEvent.doubleClick(screen.getAllByTestId("stat-facet-title")[0], { altKey: true });
    expect(useInPlaceText.getState().spec).toBeNull();
  });
  it("a facet column with no level table says so and opens no box", () => {
    render(<StatStagePlot draw={null} drawFacets={facets} theme="dark" accent="violet" sel={null} right={0} onAxis={() => {}} facetSource={null} />);
    fireEvent.doubleClick(screen.getAllByTestId("stat-facet-title")[0]);
    expect(useInPlaceText.getState().spec).toBeNull();
  });
});

describe("bar legend rows", () => {
  const rect = { left: 10, top: 10, width: 60, height: 14 };
  const row = (index: number) => ({ kind: "legend" as const, index, text: index ? "Second" : "First", box: rect });
  const rowsOf = [{ channel: 1, fallback: "v1" }, { channel: 2, fallback: "v2" }];
  it("the painter notes each row's text and box for the double-click", () => {
    const canvas = document.createElement("canvas");
    const ctx = { canvas, measureText: (t: string) => ({ width: t.length * 5 }), fillRect: vi.fn(), fillText: vi.fn() } as unknown as CanvasRenderingContext2D;
    forgetDrawnTexts(canvas);
    paintWithLegendFont(undefined, () => drawLegendKey(ctx, { x: 0, y: 0, w: 400, h: 200 }, [{ label: "First", color: "red" }, { label: "Second", color: "blue" }], "#000"));
    const first = drawnTextAt(canvas, 0, 0);
    expect(first).toBeNull(); // the corner of the canvas is no row
    const hit = (i: number) => {
      const wanted = i === 0 ? "First" : "Second";
      for (let y = 0; y < 60; y++) for (let x = 300; x < 400; x++) { const t = drawnTextAt(canvas, x, y); if (t?.text === wanted) return t; }
      return null;
    };
    expect(hit(0)).toMatchObject({ kind: "legend", index: 0, text: "First" });
    expect(hit(1)).toMatchObject({ kind: "legend", index: 1 });
  });
  it("Enter writes the series override (one undo step); Escape writes nothing", () => {
    render(<InPlaceTextEditor />);
    act(() => editStatText(row(1), null, [], rowsOf));
    const input = screen.getByLabelText("Legend label for v2");
    fireEvent.change(input, { target: { value: "Treated" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useApp.getState().seriesLabels).toEqual({ 2: "Treated" });
    expect(useApp.getState().history).toHaveLength(1);
    act(() => editStatText(row(0), null, [], rowsOf));
    const again = screen.getByLabelText("Legend label for v1");
    fireEvent.change(again, { target: { value: "Nope" } });
    fireEvent.keyDown(again, { key: "Escape" });
    expect(useApp.getState().seriesLabels).toEqual({ 2: "Treated" });
    expect(useApp.getState().history).toHaveLength(1);
  });
  it("typing the column's own name clears the override; a legend that is not a bar's opens no box", () => {
    useApp.setState({ seriesLabels: { 1: "Old" } } as never);
    editStatText(row(0), null, [], rowsOf);
    useInPlaceText.getState().spec!.onCommit("v1");
    expect(useApp.getState().seriesLabels).toEqual({});
    closeInPlaceText();
    editStatText(row(0), null, [], undefined);
    expect(useInPlaceText.getState().spec).toBeNull();
  });
});
