// Origin page labels on the real stage (F-368): the decoded figure family goes through the real resolver and the real
// `MultiPanelStage`; a label sits at `pageLabelXY` of ITS panel's plot area (the box minus uPlot's axis bands) in every fit
// mode and after a resize, and can be selected, moved, edited and deleted, each one undo step.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition } from "../../lib/composition";
import { pageLabelXY } from "../../lib/panelLayout";
import type { SpatialPanel } from "../../lib/multipanel";
import { resolveSpatialPanels } from "../../lib/originSpatialPanels";
import type { Dataset, OriginFigure } from "../../lib/types";
import { useApp } from "../../store/useApp";
import InPlaceTextEditor from "../overlays/InPlaceTextEditor";
import MultiPanelStage from "./MultiPanelStage";

const { created, MockUPlot, BANDS } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  // uPlot's axis bands (CSS px): left tick labels + title, top padding, right padding, bottom tick labels + title.
  const BANDS = { l: 62, t: 9, r: 11, b: 48 };
  const plots = livePlots<MockUPlot>();
  const created = plots.live;
  class MockUPlot {
    static pxRatio = 1;
    scales = { x: { min: 0, max: 1 } };
    width: number;
    height: number;
    bbox = { left: 0, top: 0, width: 0, height: 0 };
    constructor(public opts: { width: number; height: number }, public data: unknown[][]) {
      this.width = opts.width;
      this.height = opts.height;
      this.measure();
      plots.add(this, this);
    }
    measure(): void {
      this.bbox = { left: BANDS.l, top: BANDS.t, width: this.width - BANDS.l - BANDS.r, height: this.height - BANDS.t - BANDS.b };
    }
    destroy(): void {
      plots.drop(this);
    }
    setSize(s: { width: number; height: number }): void {
      this.width = s.width;
      this.height = s.height;
      this.measure();
    }
    setScale(): void {}
  }
  return { created, MockUPlot, BANDS };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

const here = dirname(fileURLToPath(import.meta.url));
const FX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/strip_layout.json"), "utf-8")) as {
  frames: { left: number; top: number; right: number; bottom: number }[];
};
const meta = { origin_book: "Book1", origin_column_names: ["B", "C"], x_column_name: "A" };
const ds: Dataset = {
  id: "d1", name: "Book1",
  data: { time: [1, 2, 3], values: [[5, -25], [6, 15], [7, 35]], labels: ["B", "C"], units: ["", ""], metadata: meta },
};
const fig = (layer: number, over: Partial<OriginFigure>): OriginFigure =>
  ({ name: "Graph4", layer, x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 10, y_log: false, n_curves: 1, annotations: [], frame: FX.frames[layer - 1], ...over }) as OriginFigure;
const BINS = { begin: -30, end: 80, width: 20, closed: "left", lastBin: "full", norm: "count" } as const;
const family = [
  { id: "f1", stem: "s", datasetId: "d1", siblingIds: ["d1"], figure: fig(1, { curves: [{ book: "Book1", x: "A", y: "B", style: "scatter" }] }) },
  { id: "f2", stem: "s", datasetId: "d1", siblingIds: ["d1"], figure: fig(2, { x_from: -30, x_to: 90, y_from: 0, y_to: 3, curves: [{ book: "Book1", x: "", y: "C", plotType: "histogram" as const, histBins: BINS }] }) },
];


const px = (s: string) => Number.parseFloat(s);
// above the frame, clear of its edge and its tick numbers: drawn exactly where the position function says (the edge cases: below)
const notes = [{ text: "(a)", u: -0.12, v: -0.4 }, { text: "(b)", u: 0.5, v: -0.4 }];
const labelled = family.map((e, i) => (i === 1 ? { ...e, figure: { ...e.figure, page_notes: notes } } : e));

function plotRects(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>(".qzk-spatial-panel")].map((d) => ({
    left: px(d.style.left) + BANDS.l, top: px(d.style.top) + BANDS.t,
    width: px(d.style.width) - BANDS.l - BANDS.r, height: px(d.style.height) - BANDS.t - BANDS.b,
  }));
}
// PlotStage hands the stage the store's composition (`useEffectiveComposition`); so does this host
function Host() {
  return <><MultiPanelStage composition={useApp((st) => st.composition)} /><InPlaceTextEditor /></>; // a label is typed in the shared in-place box
}
async function mount() {
  const panels: SpatialPanel[] = resolveSpatialPanels(labelled, [ds])!.panels;
  const comp = spatialComposition(panels);
  useApp.setState({ datasets: [ds], activeId: "d1", originFigures: labelled as never, composition: comp });
  const view = render(<Host />);
  await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(2));
  await screen.findByLabelText("Page label (a)");
  return view;
}
const at = (el: HTMLElement) => ({ left: px(el.style.left), top: px(el.style.top) });

beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.assign(HTMLElement.prototype, { setPointerCapture: () => {}, releasePointerCapture: () => {} });
  useApp.setState(useApp.getInitialState(), true);
});
afterEach(() => {
  cleanup(); // unmount while ResizeObserver is still stubbed: the Host rebuilds on a store change
  vi.unstubAllGlobals();
});

describe("a page label on the stage", () => {
  it("resolves onto its own panel only, with the note's place in its figure entry", () => {
    const panels = resolveSpatialPanels(labelled, [ds])!.panels;
    expect(panels[0].pageLabels).toBeUndefined();
    expect(panels[1].pageLabels?.map((l) => [l.figureId, l.index, l.text])).toEqual([["f2", 0, "(a)"], ["f2", 1, "(b)"]]);
  });

  it.each(["frames", "window", "page"] as const)("sits at the position function of its panel's plot area in fit mode %s", async (fit) => {
    const { container } = await mount();
    act(() => useApp.setState({ panelFit: fit }));
    const labels = await screen.findAllByLabelText(/Page label/);
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    const frame = plotRects(container)[1];
    labels.forEach((el, i) => {
      const want = pageLabelXY(frame, notes[i]);
      expect(at(el).left).toBeCloseTo(want.x, 6);
      expect(at(el).top).toBeCloseTo(want.y, 6);
    });
    // above and left of the panel: outside its plot area, which is the point of the layer
    expect(at(labels[0]).left).toBeLessThan(frame.left);
    expect(at(labels[0]).top).toBeLessThan(frame.top);
  });

  it("stands a label over the frame when Origin put it on the frame's left edge or over the tick numbers", async () => {
    const edge = [{ text: "(a)", u: -0.03, v: 0.03 }, { text: "(b)", u: -0.12, v: -0.04 }, { text: "(c)", u: 0.5, v: -0.02 }];
    const only = family.map((e, i) => (i === 1 ? { ...e, figure: { ...e.figure, page_notes: edge } } : e));
    useApp.setState({ datasets: [ds], activeId: "d1", originFigures: only as never, composition: spatialComposition(resolveSpatialPanels(only, [ds])!.panels) });
    const { container } = render(<Host />);
    await screen.findByLabelText("Page label (a)");
    await waitFor(() => expect(plotRects(container)[1]).toBeDefined());
    const frame = plotRects(container)[1];
    for (const t of ["(a)", "(b)", "(c)"]) {
      const el = await screen.findByLabelText(`Page label ${t}`);
      expect(at(el).top + px(el.style.fontSize) * 1.3).toBeLessThanOrEqual(frame.top + 1e-6); // wholly over the frame's top edge
    }
  });

  it("is a child of the host (over the panels), not of any panel's canvas", async () => {
    const { container } = await mount();
    const el = await screen.findByLabelText("Page label (b)");
    expect(el.closest(".qzk-page-text-layer")).not.toBeNull();
    expect(el.closest(".qzk-spatial-panel")).toBeNull();
    expect(container.querySelectorAll(".qzk-page-text-layer")).toHaveLength(1);
  });

  it("deletes with the Delete key, and undo brings it back", async () => {
    await mount();
    const el = await screen.findByLabelText("Page label (b)");
    el.focus();
    fireEvent.keyDown(el, { key: "Delete" });
    await waitFor(() => expect(screen.queryByLabelText("Page label (b)")).toBeNull());
    expect(useApp.getState().originFigures[1].figure.page_notes?.map((n) => n.text)).toEqual(["(a)"]);
    expect(useApp.getState().datasets).toHaveLength(1); // the app's own Delete never ran
    act(() => useApp.getState().undo());
    expect(await screen.findByLabelText("Page label (b)")).toBeTruthy();
  });

  it("edits its text on a double click and Enter", async () => {
    await mount();
    fireEvent.doubleClick(await screen.findByLabelText("Page label (a)"));
    const input = (await screen.findByLabelText("Page label text")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "(A)" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByLabelText("Page label (A)")).toBeTruthy();
    expect(useApp.getState().originFigures[1].figure.page_notes?.[0].text).toBe("(A)");
  });

  it("keeps the typed text when the user clicks elsewhere", async () => {
    await mount();
    fireEvent.doubleClick(await screen.findByLabelText("Page label (a)"));
    const input = (await screen.findByLabelText("Page label text")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "(A)" } });
    fireEvent.blur(input);
    expect(await screen.findByLabelText("Page label (A)")).toBeTruthy();
    expect(useApp.getState().originFigures[1].figure.page_notes?.[0].text).toBe("(A)");
  });

  it("moves with a drag, by the drag's share of its panel's frame, and a click that does not move changes nothing", async () => {
    const { container } = await mount();
    const frame = plotRects(container)[1];
    const el = await screen.findByLabelText("Page label (a)");
    fireEvent.pointerDown(el, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(el, { clientX: 100 + frame.width / 4, clientY: 100 + frame.height / 2, pointerId: 1 });
    fireEvent.pointerUp(el, { pointerId: 1 });
    await waitFor(() => expect(useApp.getState().originFigures[1].figure.page_notes?.[0].u).toBeCloseTo(-0.12 + 0.25, 6));
    expect(useApp.getState().originFigures[1].figure.page_notes?.[0].v).toBeCloseTo(-0.4 + 0.5, 6);
    const b = await screen.findByLabelText("Page label (b)");
    fireEvent.pointerDown(b, { button: 0, clientX: 5, clientY: 5, pointerId: 1 });
    fireEvent.pointerUp(b, { pointerId: 1 });
    expect(useApp.getState().originFigures[1].figure.page_notes?.[1]).toEqual(notes[1]);
  });

  it("leaves room for a label above the top panel and left of the first column, so the host's edge never hides it", async () => {
    const top = family.map((e, i) => (i === 0 ? { ...e, figure: { ...e.figure, page_notes: [{ text: "(t)", u: -0.2, v: -0.12 }] } } : e));
    const comp = spatialComposition(resolveSpatialPanels(top, [ds])!.panels);
    useApp.setState({ datasets: [ds], activeId: "d1", originFigures: top as never, composition: comp });
    const { container } = render(<Host />);
    const el = await screen.findByLabelText("Page label (t)");
    const frame = plotRects(container)[0];
    const want = pageLabelXY(frame, { u: -0.2, v: -0.12 });
    expect(at(el).left).toBeCloseTo(want.x, 6);
    expect(at(el).top).toBeCloseTo(want.y, 6);
    expect(at(el).left).toBeGreaterThanOrEqual(0);
    expect(at(el).top).toBeGreaterThanOrEqual(0);
  });

  it("a page without labels mounts no layer content", async () => {
    const panels = resolveSpatialPanels(family, [ds])!.panels;
    const comp = spatialComposition(panels);
    useApp.setState({ datasets: [ds], activeId: "d1", composition: comp });
    const { container } = render(<MultiPanelStage composition={comp} />);
    await waitFor(() => expect(created.length).toBe(2));
    expect(container.querySelector("[data-page-label]")).toBeNull();
  });

  describe("Add label here", () => {
    const hostOf = (container: HTMLElement) => container.querySelector(".qzk-page-text-layer")!.parentElement!;
    const rightClick = (container: HTMLElement, x: number, y: number) => fireEvent.contextMenu(hostOf(container), { clientX: x, clientY: y });

    it("pins a new label to the panel under the click at the click's place in its frame; one undo step; then the text is typed", async () => {
      const { container } = await mount();
      const frame = plotRects(container)[1];
      rightClick(container, frame.left + frame.width * 0.25, frame.top + frame.height * 0.5);
      fireEvent.click(await screen.findByRole("menuitem", { name: "Add label here" }));
      const notesNow = () => useApp.getState().originFigures[1].figure.page_notes!;
      expect(notesNow()).toHaveLength(3);
      expect(notesNow()[2].u).toBeCloseTo(0.25, 6);
      expect(notesNow()[2].v).toBeCloseTo(0.5, 6);
      const input = (await screen.findByLabelText("Page label text")) as HTMLInputElement; // in edit at once
      fireEvent.change(input, { target: { value: "(c)" } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(await screen.findByLabelText("Page label (c)")).toBeTruthy();
      expect(useApp.getState().history).toHaveLength(2); // the add and the retyping: one step each
      act(() => { useApp.getState().undo(); useApp.getState().undo(); });
      expect(notesNow()).toHaveLength(2);
    });

    it("on the other panel, a click beside the pages goes to the nearest one, and a page without labels offers it as well", async () => {
      const panels = resolveSpatialPanels(family, [ds])!.panels;
      const comp = spatialComposition(panels);
      useApp.setState({ datasets: [ds], activeId: "d1", originFigures: family as never, composition: comp });
      const { container } = render(<MultiPanelStage composition={comp} />);
      await waitFor(() => expect(created.length).toBe(2));
      await waitFor(() => expect(container.querySelector(".qzk-page-text-layer")).not.toBeNull());
      const frame = plotRects(container)[0];
      const add = await waitFor(() => { // the listener comes with an effect: click again until it is there
        rightClick(container, frame.left - 20, frame.top - 20); // beside the first panel, outside every frame
        return screen.getByRole("menuitem", { name: "Add label here" });
      }, { timeout: 5000 });
      fireEvent.click(add);
      const added = useApp.getState().originFigures[0].figure.page_notes!;
      expect(added).toHaveLength(1);
      expect(added[0].u).toBeLessThan(0);
      expect(added[0].v).toBeLessThan(0);
    });

    it("a right-click on a label keeps the label's own handling", async () => {
      const { container } = await mount();
      fireEvent.contextMenu(await screen.findByLabelText("Page label (a)"));
      expect(screen.queryByRole("menuitem", { name: "Add label here" })).toBeNull();
      expect(container).toBeTruthy();
    });
  });
});
