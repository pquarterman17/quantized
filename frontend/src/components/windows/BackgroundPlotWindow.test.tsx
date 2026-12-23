// BackgroundPlotWindow renders a background (unfocused) window's LIVE data
// through the same usePlotPayload/PlotViewport core the focused PlotStage
// uses, driven by the window's OWN PlotView rather than the live singleton
// store fields, and with NO tool plugins/overlays (MULTI_PLOT_PLAN item 4,
// Key Decision 2). Item 15 makes it the render-MODE dispatcher too: the
// view's polar/stat/stack flags pick the content while the live singletons
// hold whatever the FOCUSED window is doing — proven per mode below. Real
// uPlot needs a browser canvas/layout engine neither jsdom nor this test
// cares about, so the constructor is mocked to a lightweight recorder (same
// pattern as MultiPanelStage.test.tsx); statRender.draw is mocked to a
// recorder likewise (Canvas2D has no queryable output in jsdom).

import { render, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { spatialComposition, type SpatialComposition } from "../../lib/composition";
import { createFigureDocument, figureDocumentToPlotView } from "../../lib/figureDocument";
import { captureFit } from "../../lib/figureOverlays";
import { defaultPlotView, type PlotView } from "../../lib/plotview";
import type { DataStruct, Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import BackgroundPlotWindow from "./BackgroundPlotWindow";
import { SINGLE_X } from "../../test/overlayBinding";

/** `defaultPlotView()` with the axis box switched OFF. The box is ON by default
 *  (all four sides — see `store/useApp.ts`), and it is a DECORATION plugin, not
 *  a tool plugin. These tests count `opts.plugins` to prove a background window
 *  activates no TOOL plugins, so they opt out of the box to keep the "one
 *  plugin = the thing under test" idiom readable — the same convention
 *  `MultiPanelStage.test.tsx` uses. The legend is off for the same reason
 *  (gap audit 2 #3): a shown legend adds the frame-vars LAYOUT plugin that
 *  places it, exactly as the focused stage does. */
function noBoxView(): PlotView {
  return { ...defaultPlotView(), showAxisBox: false, showLegend: false };
}

const { plots, created, MockUPlot, statDrawCalls } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  const plots = livePlots<{ opts: unknown; data: unknown }>();
  const created = plots.live;
  const statDrawCalls: unknown[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    // uPlot keeps the opts' series objects as its live series; the mock does
    // the same so a display-only patch (setSeries / redraw) is readable.
    series: { show?: boolean }[];
    constructor(opts: { series: { show?: boolean }[] }, data: unknown) {
      plots.add(this, { opts, data });
      this.series = opts.series;
    }
    destroy(): void {
      plots.drop(this);
    }
    setSize(): void {}
    setScale(): void {}
    setSeries(i: number, o: { show?: boolean }): void {
      if (o.show != null) this.series[i].show = o.show;
    }
    redraw(): void {}
    batch(fn: () => void): void {
      fn();
    }
  }
  return { plots, created, MockUPlot, statDrawCalls };
});
vi.mock("uplot", () => ({ default: MockUPlot }));
// The statistics core delegates every paint to statRender.draw — record the
// StatDrawData it was handed (jsdom's canvas has no 2d context to inspect).
vi.mock("../Stage/statRender", () => ({
  draw: (_canvas: unknown, _host: unknown, data: unknown) => {
    statDrawCalls.push(data);
  },
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DATA: DataStruct = {
  time: [0, 1, 2, 3],
  values: [[10], [20], [30], [40]],
  labels: ["a"],
  units: [""],
  metadata: {},
};

const DATASET: Dataset = { id: "d1", name: "ds1", data: DATA };

// Two value channels — enough for the stack mode's ≥2-plotted gate.
const DATA2: DataStruct = {
  time: [0, 1, 2, 3],
  values: [
    [10, 100],
    [20, 200],
    [30, 300],
    [40, 400],
  ],
  labels: ["a", "b"],
  units: ["", ""],
  metadata: {},
};

const DATASET2: Dataset = { id: "d2", name: "ds2", data: DATA2 };

// Stubbed for the WHOLE file (not per-test) — see WindowCanvas.test.tsx's
// identical comment for why a per-test stub/unstub risks a stray late-
// resolving fetchPlot promise throwing between tests.
beforeAll(() => vi.stubGlobal("ResizeObserver", MockResizeObserver));
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  created.length = 0;
  plots.all.length = 0;
  statDrawCalls.length = 0;
  useApp.setState({ defaultLineWidth: 1.5, defaultTrace: "Line" });
});
afterEach(() =>
  useApp.setState({
    fitOverlay: null,
    datasets: [],
    polarMode: false,
    statMode: false,
    stackMode: false,
    insetMode: false,
    autoSeriesStyles: false,
    windowArrangements: {},
  }),
);

describe("BackgroundPlotWindow", () => {
  it("with no bound dataset, shows an empty state and builds no uPlot instance", () => {
    render(<BackgroundPlotWindow dataset={null} view={defaultPlotView()} />);
    expect(created).toHaveLength(0);
  });

  it("with a bound dataset, renders the SAME live data pipeline as the focused window (no tool plugin)", async () => {
    render(<BackgroundPlotWindow dataset={DATASET} view={noBoxView()} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const opts = created[0].opts as { plugins: unknown[] };
    // tool="zoom" + no refLines/annotations/errorBars/wheelZoom/peakWizardEdit
    // activates none of buildOpts's tool/decoration plugins.
    expect(opts.plugins).toHaveLength(0);
  });

  // The COUNTERPART to `noBoxView()` above, and the only end-to-end pin that a
  // plot is actually boxed with NO configuration at all: `defaultPlotView()` is
  // passed through untouched, so this fails if the default flips back, if the
  // view→`axisBox` prop wiring breaks, or if `buildOpts` stops pushing the
  // plugin. `useApp.test.ts` pins the default VALUE and that the store agrees
  // with `defaultPlotView()`; this pins that the value reaches a real render.
  // (`PlotStage` is deliberately never mounted in jsdom — see its test's
  // header — so a background window is the closest mountable stand-in.)
  it("a window taking defaultPlotView() unmodified is boxed — the axis box plus the legend's frame vars", async () => {
    expect(defaultPlotView().showAxisBox).toBe(true); // guard the guard
    render(<BackgroundPlotWindow dataset={DATASET} view={defaultPlotView()} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const opts = created[0].opts as { plugins: unknown[] };
    // Exactly two: the decoration and (gap audit 2 #3) the frame-vars layout
    // plugin the shown legend is placed by — no tool plugin came along.
    expect(opts.plugins).toHaveLength(2);
  });

  it("draws an exchanged view turned, as the focused window does (X vertical, Y along the bottom)", async () => {
    render(<BackgroundPlotWindow dataset={DATASET} view={{ ...noBoxView(), exchangeXY: true }} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const opts = created[0].opts as { scales: { x: { ori?: number }; y: { ori?: number } }; axes: { side?: number }[] };
    expect(opts.scales.x.ori).toBe(1);
    expect(opts.scales.y.ori).toBe(0);
    expect(opts.axes[0].side).toBe(3); // X axis on the left
  });

  it("ignores the singleton store's tool overlays entirely (decision #2 — focused-window-only)", async () => {
    // A background window must NEVER show a fit/peak/baseline/deriv overlay
    // even if the LIVE singleton happens to have one set (e.g. from whatever
    // the focused window is doing) — it always passes null regardless.
    useApp.setState({ fitOverlay: { datasetId: "d1", binding: SINGLE_X, y: [1, 2, 3, 4] } });
    render(<BackgroundPlotWindow dataset={DATASET} view={defaultPlotView()} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const data = created[0].data as unknown[][];
    // Only x + the one data channel — no extra "fit" series column appended.
    expect(data).toHaveLength(2);
  });

  it("draws its FIGURE's saved fit (lane C, review #6) -- as its page panel and exports do -- unless stale", async () => {
    const view = { ...defaultPlotView(), yKeys: [0] };
    const fit = { datasetId: "d1", binding: SINGLE_X, y: [11, 21, 31, 41] };
    const document = createFigureDocument({ id: "f", name: "F", datasetId: "d1", view, overlays: captureFit(fit, DATASET) });
    useApp.setState({ staleFits: [] });
    const { unmount } = render(<BackgroundPlotWindow dataset={DATASET} view={view} document={document} />);
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0].data as unknown[][]).toHaveLength(3); // x + the channel + the saved fit
    expect((created[0].data as unknown[][])[2]).toEqual([11, 21, 31, 41]);
    unmount();
    created.length = 0;
    useApp.setState({ staleFits: ["d1"] });
    render(<BackgroundPlotWindow dataset={DATASET} view={view} document={document} />);
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0].data as unknown[][]).toHaveLength(2);
    useApp.setState({ staleFits: [] });
  });

  it("reflects the window's OWN view (e.g. yScale) rather than the live singleton", async () => {
    const view = { ...defaultPlotView(), yScale: "log" as const };
    render(<BackgroundPlotWindow dataset={DATASET} view={view} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const opts = created[0].opts as { scales: { y: { distr: number } } };
    expect(opts.scales.y.distr).toBe(3); // uPlot's log-scale distr code
  });

  // BUG-014 finding 4: an empty display name hides a series from the legend,
  // never from the plot. Gap audit 2 #3: the background window now draws the
  // same legend the focused one does, so the empty rename leaves the series
  // drawn and its row out, while the other series keeps its row.
  it("an empty rename keeps the series drawn and shows no legend row", async () => {
    const view = { ...noBoxView(), yKeys: [0, 1], seriesLabels: { 1: "" }, showLegend: true };
    const { container } = render(<BackgroundPlotWindow dataset={DATASET2} view={view} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const series = (created[0].opts as { series: { show?: boolean; label?: string }[] }).series;
    expect(series).toHaveLength(3);
    expect(series[2].show).not.toBe(false);
    await waitFor(() => expect(container.querySelector(".qzk-legend")).not.toBeNull());
    const rows = [...container.querySelectorAll(".qzk-legend .it")].map((r) => r.textContent);
    expect(rows).toEqual(["a"]);
  });

  // Gap audit 2 #3: an unfocused window used to drop its drawn shapes and its
  // legend, so the same graph looked different depending on focus.
  it("draws the view's shapes (the shapes plugin is wired) like the focused window", async () => {
    const view: PlotView = {
      ...noBoxView(),
      shapes: [{ id: "s1", kind: "arrow", x1: 0, y1: 10, x2: 2, y2: 30 }],
    };
    render(<BackgroundPlotWindow dataset={DATASET} view={view} />);
    await waitFor(() => expect(created).toHaveLength(1));
    expect((created[0].opts as { plugins: unknown[] }).plugins).toHaveLength(1);
  });

  it("shows the view's legend (title, corner, renamed rows) read-only, and none when showLegend is off", async () => {
    const view: PlotView = {
      ...noBoxView(), yKeys: [0, 1], seriesLabels: { 0: "first" }, legendTitle: "Samples", legendPos: "nw",
      hiddenChannels: [1], showLegend: true,
    };
    // The live singleton disagrees on every input: the legend must follow the view.
    useApp.setState({ seriesLabels: { 0: "WRONG" }, legendTitle: "WRONG", legendPos: "se", showLegend: false });
    const { container, rerender } = render(<BackgroundPlotWindow dataset={DATASET2} view={view} />);
    await waitFor(() => expect(container.querySelector(".qzk-legend")).not.toBeNull());
    const box = container.querySelector(".qzk-legend")!;
    expect(box.classList.contains("nw")).toBe(true);
    expect(box.querySelector(".qzk-legend-title")?.textContent).toBe("Samples");
    const rows = [...box.querySelectorAll(".it")].filter((r) => !r.classList.contains("qzk-legend-title"));
    expect(rows.map((r) => r.textContent)).toEqual(["first", "b"]);
    // Read-only: no toggles, no reorder buttons; the hidden channel is greyed.
    expect(box.querySelector('[role="checkbox"]')).toBeNull();
    expect(box.querySelector("button")).toBeNull();
    expect((rows[1] as HTMLElement).style.opacity).toBe("0.4");
    rerender(<BackgroundPlotWindow dataset={DATASET2} view={{ ...view, showLegend: false }} />);
    await waitFor(() => expect(container.querySelector(".qzk-legend")).toBeNull());
    useApp.setState({ seriesLabels: {}, legendTitle: null, legendPos: "auto", showLegend: true });
  });

  it("a linkGroup joins the uPlot cursor-sync group + x-range sync hook (item 13); no group = no sync patch", async () => {
    render(<BackgroundPlotWindow dataset={DATASET} view={defaultPlotView()} linkGroup={2} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const linked = created[0].opts as {
      cursor: { sync?: { key: string } };
      hooks?: { setScale?: unknown[] };
    };
    expect(linked.cursor.sync?.key).toBe("qz-win-link-2");
    expect(linked.hooks?.setScale).toHaveLength(1);

    created.length = 0;
    render(<BackgroundPlotWindow dataset={DATASET} view={defaultPlotView()} linkGroup={null} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const unlinked = created[0].opts as {
      cursor: { sync?: unknown };
      hooks?: { setScale?: unknown[] };
    };
    expect(unlinked.cursor.sync).toBeUndefined();
    expect(unlinked.hooks?.setScale).toBeUndefined();
  });

  it("a linkYGroup adds the y-range sync hook only: no cursor sync of its own (gap audit 4 G19)", async () => {
    render(<BackgroundPlotWindow dataset={DATASET} view={defaultPlotView()} linkYGroup={3} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const opts = created[0].opts as { cursor: { sync?: unknown }; hooks?: { setScale?: unknown[] } };
    expect(opts.cursor.sync).toBeUndefined();
    expect(opts.hooks?.setScale).toHaveLength(1);

    created.length = 0;
    render(<BackgroundPlotWindow dataset={DATASET} view={defaultPlotView()} linkGroup={1} linkYGroup={1} />);
    await waitFor(() => expect(created).toHaveLength(1));
    expect((created[0].opts as { hooks?: { setScale?: unknown[] } }).hooks?.setScale).toHaveLength(2);
  });
});

// Item 15 — alternate render modes from the window's OWN view. Each proof
// pins the corresponding live singleton to the OPPOSITE state, so a pass can
// only come from the view-driven dispatch.

/** Mirrors WindowCanvas's dataset binding (datasets.find by the window's
 *  datasetId): a store row-state toggle replaces the dataset object and
 *  re-renders the window with the fresh reference — the rowstate-chokepoint
 *  propagation path the row-exclusion test below exercises. */
function StoreBoundWindow({ id, view }: { id: string; view: PlotView }) {
  const dataset = useApp((s) => s.datasets.find((d) => d.id === id) ?? null);
  return <BackgroundPlotWindow dataset={dataset} view={view} />;
}

describe("BackgroundPlotWindow — item 15 alternate render modes", () => {
  it("view.polarMode renders the polar Canvas2D core while the live singleton polarMode is false", async () => {
    expect(useApp.getState().polarMode).toBe(false);
    const view = { ...defaultPlotView(), polarMode: true };
    const { container } = render(<BackgroundPlotWindow dataset={DATASET} view={view} />);
    // Polar is a Canvas2D renderer: a real <canvas>, and neither an XY uPlot
    // instance nor a stat draw call.
    expect(container.querySelector("canvas")).not.toBeNull();
    await new Promise((r) => setTimeout(r, 10)); // let any stray XY fetch land
    expect(created).toHaveLength(0);
    expect(statDrawCalls.filter((d) => d != null)).toHaveLength(0);
  });

  it("live singleton mode flags are IGNORED — the dispatch reads the window's own view", async () => {
    // Every alternate flag lit on the singletons (as if the FOCUSED window
    // were showing polar/stat/stack/inset) — this window's view says plain XY.
    useApp.setState({ polarMode: true, statMode: true, stackMode: true, insetMode: true });
    render(<BackgroundPlotWindow dataset={DATASET} view={defaultPlotView()} />);
    await waitFor(() => expect(created).toHaveLength(1)); // the plain XY viewport…
    await new Promise((r) => setTimeout(r, 10));
    expect(created).toHaveLength(1); // …and no inset joined it either
    expect(statDrawCalls.filter((d) => d != null)).toHaveLength(0);
  });

  it("view.statMode renders the statistics core; a live row-exclusion toggle propagates (rowstate chokepoint)", async () => {
    useApp.setState({ datasets: [DATASET] });
    expect(useApp.getState().statMode).toBe(false);
    const view = { ...defaultPlotView(), statMode: true };
    render(<StoreBoundWindow id="d1" view={view} />);
    // Offline box-stats fallback (no backend in jsdom): one box per plotted
    // channel over all 4 rows.
    await waitFor(() => {
      const last = statDrawCalls.at(-1) as { mode: string; boxes: { n: number }[] } | null;
      expect(last?.mode).toBe("box");
      expect(last?.boxes[0]?.n).toBe(4);
    });
    expect(created).toHaveLength(0); // Canvas2D — no uPlot instance at all

    // The row-state proof: exclusion flows through lib/rowstate.analysisData
    // (useStatStage's chokepoint) into the background window's stats.
    useApp.getState().toggleRowExcluded("d1", 0);
    await waitFor(() => {
      const last = statDrawCalls.at(-1) as { boxes: { n: number }[] } | null;
      expect(last?.boxes[0]?.n).toBe(3);
    });
  });

  it("view.stackMode renders one uPlot panel per channel — per-window sync key, no tool plugins", async () => {
    expect(useApp.getState().stackMode).toBe(false);
    const view = { ...noBoxView(), stackMode: true };
    render(<BackgroundPlotWindow dataset={DATASET2} view={view} />);
    await waitFor(() => expect(created).toHaveLength(2)); // one panel per channel
    for (const c of created) {
      const opts = c.opts as { plugins: unknown[]; cursor: { sync?: { key: string } } };
      expect(opts.plugins).toHaveLength(0); // non-interactive (Key Decision 2)
      // This window's panels sync among THEMSELVES — never with the focused
      // stage's "qz-multipanel" group or another window's panels.
      expect(opts.cursor.sync?.key).toMatch(/^qz-win-stack-/);
    }
  });

  it("view.stackMode uses its own publication template while preserving global trace defaults", async () => {
    useApp.setState({ defaultLineWidth: 9, defaultTrace: "Line + markers" });
    const view = { ...defaultPlotView(), stackMode: true, plotTemplate: "poster" };
    render(<BackgroundPlotWindow dataset={DATASET2} view={view} />);
    await waitFor(() => expect(created).toHaveLength(2));
    for (const panel of created) {
      const opts = panel.opts as {
        axes: { font?: string }[];
        series: { width?: number; points?: { show?: boolean } }[];
      };
      expect(opts.axes[0].font).toContain("18px");
      expect(opts.series[1].width).toBe(3.5);
      expect(opts.series[1].points?.show).toBe(true);
    }
  });

  it("view.stackMode with a single plotted channel falls back to the plain XY path (PlotStage's own gate)", async () => {
    const view = { ...defaultPlotView(), stackMode: true };
    render(<BackgroundPlotWindow dataset={DATASET} view={view} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const opts = created[0].opts as { cursor: { sync?: unknown } };
    expect(opts.cursor.sync).toBeUndefined(); // the XY path, unlinked
  });

  // FIGURE_AUTHORING_WORKFLOW_PLAN F4.4 review round L2: a faceted window
  // with <2 plotted channels must NOT silently degrade to the plain XY
  // fallback just because it lost focus -- `view.facetKey` is a durable,
  // bindings-owned binding (this window's OWN, not the live singleton's),
  // so a background window renders the SAME facet grid a focused one would.
  it("view.stackMode with a single plotted channel AND a facetKey binding renders a facet grid, not the plain XY fallback (L2)", async () => {
    const view = { ...defaultPlotView(), stackMode: true, facetKey: 0 };
    render(<BackgroundPlotWindow dataset={DATASET} view={view} />);
    // "a" (channel 0) has 4 distinct values -> 4 facet panels, not 1 plain plot.
    await waitFor(() => expect(created).toHaveLength(4));
  });

  // BUG-014 round 3: a background window's facet grid is a SECOND caller of
  // `useMultiPanelStage` (`BackgroundAltModes.tsx`'s `BackgroundStackWindow`),
  // and it did not pass `seriesLabels` even though `durableComposition` above
  // proves this window renders a real facet grid, not just the plain stack —
  // so a rename reached every OTHER leg (focused stage, flat export, facet
  // export) but a background window's facet panels still read the derived
  // "Signal (au)". Mirrors `MultiPanelStage.test.tsx`'s focused-window twin.
  it("a legend rename reaches every facet panel's legend, verbatim, in a BACKGROUND window too", async () => {
    const UNITS: DataStruct = {
      time: [0, 1, 2, 3],
      values: [
        [1, 100],
        [1, 200],
        [2, 300],
        [2, 400],
      ],
      labels: ["batch", "Signal"],
      units: ["", "au"],
      metadata: {},
    };
    const view = {
      ...defaultPlotView(),
      stackMode: true,
      facetKey: 0,
      yKeys: [1],
      seriesLabels: { 1: "Loop 1" },
    };
    render(<BackgroundPlotWindow dataset={{ id: "d1", name: "ds1", data: UNITS }} view={view} />);
    await waitFor(() => expect(created).toHaveLength(2));
    const labels = (created as { opts: { series: { label?: string }[] } }[]).map(
      (panel) => panel.opts.series[1].label,
    );
    expect(labels).toEqual(["Loop 1", "Loop 1"]);
  });

  // BUG-014 round 4, the background twins of `MultiPanelStage.test.tsx`'s
  // stack/break pair. The rename has to reach the same slot here: a
  // background window builds its panels through the SAME
  // `useMultiPanelStage` legs, `buildOpts` shows no legend in them, so the
  // panel's y-axis label is the only place the name appears — while this
  // window's own export (`buildStageFigureSpec`, reached once it is focused)
  // carries the rename either way.
  it("a legend rename reaches the renamed channel's STACK panel, verbatim, in a BACKGROUND window too", async () => {
    const UNITS: DataStruct = {
      time: [0, 1, 2, 3],
      values: [
        [10, 100],
        [20, 200],
        [30, 300],
        [40, 400],
      ],
      labels: ["Field", "Signal"],
      units: ["T", "au"],
      metadata: {},
    };
    const view = { ...defaultPlotView(), stackMode: true, seriesLabels: { 1: "Loop 1" } };
    render(<BackgroundPlotWindow dataset={{ id: "d1", name: "ds1", data: UNITS }} view={view} />);
    await waitFor(() => expect(created).toHaveLength(2));
    // Non-vacuous: panel 0 carries no rename and must still read its derived
    // "label (unit)".
    expect((created as { opts: { axes: { label?: string }[] } }[]).map((p) => p.opts.axes[1]?.label)).toEqual([
      "Field (T)",
      "Loop 1",
    ]);
  });

  it("a legend rename reaches every X-BREAK panel, verbatim, in a BACKGROUND window too", async () => {
    const UNITS: DataStruct = {
      time: [0, 1, 2, 3],
      values: [
        [10, 100],
        [20, 200],
        [30, 300],
        [40, 400],
      ],
      labels: ["Field", "Signal"],
      units: ["T", "au"],
      metadata: {},
    };
    const view = {
      ...defaultPlotView(),
      stackMode: true,
      yKeys: [1],
      seriesLabels: { 1: "Loop 1" },
    };
    // The break arrangement a background window can render: derived from the
    // window's OWN document (`durableComposition`'s `plot.axisBreaks.x`),
    // never the transient singleton — BUG-012 review F5.
    const document = createFigureDocument({
      id: "fig-w1",
      name: "w1",
      datasetId: "d1",
      view,
      axisBreaks: { x: [[1, 2]] },
    });
    render(
      <BackgroundPlotWindow
        dataset={{ id: "d1", name: "ds1", data: UNITS }}
        view={view}
        document={document}
      />,
    );
    await waitFor(() => expect(created).toHaveLength(2));
    // Panel 0 carries the renamed title; a right-of-seam panel shares its y
    // axis and drops a repeated title (narrow-window break layout).
    expect((created as { opts: { axes: { label?: string }[] } }[]).map((p) => p.opts.axes[1]?.label)).toEqual([
      "Loop 1",
      undefined,
    ]);
  });

  it("S1 (b): a saved x-break with stackMode off cycles its panels' dashes by channel, as its export does", async () => {
    const GAP: DataStruct = {
      time: [0, 1, 2, 3],
      values: [[10, 100, 5], [20, 200, 6], [30, 300, 7], [40, 400, 8]],
      labels: ["A", "B", "C"], units: ["", "", ""], metadata: {},
    };
    const view = { ...defaultPlotView(), stackMode: false };
    const document = createFigureDocument({ id: "fig-w1", name: "w1", datasetId: "d1", view, axisBreaks: { x: [[1, 2]] } });
    useApp.setState({ autoSeriesStyles: true });
    render(<BackgroundPlotWindow dataset={{ id: "d1", name: "ds1", data: GAP }} view={view} document={document} />);
    await waitFor(() => expect(created).toHaveLength(2));
    const dashes = (created as { opts: { series: { dash?: number[] }[] } }[]).map((p) => p.opts.series.slice(1).map((s) => s.dash));
    expect(dashes).toEqual([[undefined, [8, 4], [2, 4]], [undefined, [8, 4], [2, 4]]]);
  });

  it("a facetKey pointing at a column with no finite levels still falls back to the plain XY path, never a crash", async () => {
    const view = { ...defaultPlotView(), stackMode: true, facetKey: 99 };
    render(<BackgroundPlotWindow dataset={DATASET} view={view} />);
    await waitFor(() => expect(created).toHaveLength(1));
  });

  it("view.insetMode renders the magnifier inset alongside the XY viewport (previously dropped while unfocused)", async () => {
    expect(useApp.getState().insetMode).toBe(false);
    const view = { ...defaultPlotView(), insetMode: true };
    render(<BackgroundPlotWindow dataset={DATASET} view={view} />);
    await waitFor(() => expect(created).toHaveLength(2)); // main viewport + inset
  });
});

// Sol review round (G4): BackgroundXYWindow computed `usePlotPayload`'s
// `errorSpans` (the hook always returns it) but never DESTRUCTURED it, so
// it never reached `PlotViewport` — a PRE-EXISTING gap (verified against
// `git show 9ff084a:...BackgroundPlotWindow.tsx` and `55566cd`: neither
// `errorSpans` nor any `document` prop existed there) that predates G4 and
// already meant an ordinary dataset's rich `errorRoles` silently vanished
// the moment its window lost focus. Fixed by consuming `errorSpans` AND
// threading this window's own `document.bindings.errors` through as
// `documentErrors`, mirroring PlotStage's own wiring exactly.
const RICH_DATA: DataStruct = {
  time: [0, 1, 2, 3],
  values: [
    [10, 1, 1],
    [20, 1, 1],
    [30, 1, 1],
    [40, 1, 1],
  ],
  labels: ["Y", "ep", "em"],
  units: ["", "", ""],
  metadata: {},
};
const RICH_DATASET: Dataset = { id: "rich1", name: "rich", data: RICH_DATA };

/** A FigureDocument whose ONLY error data is a rich (asymmetric) pair --
 *  unrepresentable by the legacy `errKeys` projection, so `view.errKeys`
 *  ends up empty and `errorBars` (the legacy plugin's input) is empty too.
 *  Any error-bar rendering here can ONLY come from `errorSpans`. */
function richErrorDocument() {
  const seedView = { ...noBoxView(), yKeys: [0] };
  return createFigureDocument({
    id: "fig-rich",
    name: "Rich Figure",
    datasetId: "rich1",
    view: seedView,
    mark: "line",
    errors: [
      { channel: 1, target: 0, axis: "y", side: "+" },
      { channel: 2, target: 0, axis: "y", side: "-" },
    ],
  });
}

describe("BackgroundPlotWindow — Sol review round: figure-scoped rich errors survive losing focus", () => {
  // RED-FIRST: a rich-error FigureDocument must render its error spans
  // identically whether its window is focused (PlotStage, unaffected by
  // this change) or NOT (this component) -- the visible figure must not
  // depend on focus state. Before the fix: `opts.plugins` had length 0 (no
  // errorSpansPlugin, no errorBarsPlugin either — the legacy `errKeys`
  // projection cannot express an asymmetric pair at all).
  it("renders the errorSpansPlugin for a document's asymmetric pair (documentErrors threaded through)", async () => {
    const document = richErrorDocument();
    // No legend: its frame-vars layout plugin is not under test here.
    const view = { ...figureDocumentToPlotView(document), showLegend: false };
    render(<BackgroundPlotWindow dataset={RICH_DATASET} view={view} document={document} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const opts = created[0].opts as { plugins: unknown[] };
    expect(opts.plugins).toHaveLength(1); // errorSpansPlugin only (no legacy bars, no color-by)
  });

  // Without a `document` prop (an ordinary, non-editable-figure window),
  // behavior is UNCHANGED: no rich source, no plugin.
  it("without a document prop, an ordinary window with no errKeys still renders no error plugin", async () => {
    render(<BackgroundPlotWindow dataset={RICH_DATASET} view={noBoxView()} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const opts = created[0].opts as { plugins: unknown[] };
    expect(opts.plugins).toHaveLength(0);
  });

  // Control: an ordinary LEGACY (symmetric-Y, errKeys-driven) window's
  // background rendering is byte-identical unchanged by this fix -- it
  // never touches `errKeys`/`errorBars`, only adds `errorSpans` consumption.
  it("control: a legacy symmetric-Y errKeys window still renders via errorBarsPlugin in the background", async () => {
    const view = { ...noBoxView(), yKeys: [0], errKeys: { 0: 1 } };
    render(<BackgroundPlotWindow dataset={RICH_DATASET} view={view} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const opts = created[0].opts as { plugins: unknown[] };
    expect(opts.plugins).toHaveLength(1); // errorBarsPlugin (legacy path, untouched)
  });

  // ── P3.3 auto dash/marker cycle: focus is not a styling input ─────────────
  // A background window is a live preview tiled BESIDE the focused one so the
  // two can be compared curve by curve. Before this it passed no cycle, so with
  // the preference on series 2 and 3 were dashed in the focused window and solid
  // in the neighbour, and clicking either window swapped which was which — the
  // "window silently changing appearance on focus move" class this component's
  // own header names. `useStageSeriesCycle.test.ts` pins that the focused and
  // background DECISIONS are the same function of the same view; this pins that
  // the decision actually reaches this window's uPlot options.
  describe("auto dash/marker cycle (P3.3)", () => {
    const dashes = (i = 0) =>
      ((created[i].opts as { series: { dash?: number[] }[] }).series ?? [])
        .slice(1)
        .map((ser) => ser.dash);

    it("OFF: no series carries a dash — unchanged from before the feature", async () => {
      useApp.setState({ autoSeriesStyles: false });
      render(<BackgroundPlotWindow dataset={DATASET2} view={noBoxView()} />);
      await waitFor(() => expect(created).toHaveLength(1));
      expect(dashes()).toEqual([undefined, undefined]);
    });

    it("ON: the background window cycles by display position, like the focused one", async () => {
      useApp.setState({ autoSeriesStyles: true });
      render(<BackgroundPlotWindow dataset={DATASET2} view={noBoxView()} />);
      await waitFor(() => expect(created).toHaveLength(1));
      // seriesStyleCycle's DASH table: solid = no dash, dashed = [8,4].
      expect(dashes()).toEqual([undefined, [8, 4]]);
    });

    it("ON: refused for a view whose export cannot follow (stackMode), from the window's OWN view", async () => {
      // The live singletons stay plain — a background window is judged by the
      // view it draws from. stackMode with <2 plotted channels still renders the
      // plain XY path here, so the gate (not the dispatcher) is what refuses.
      useApp.setState({ autoSeriesStyles: true });
      render(<BackgroundPlotWindow dataset={DATASET2} view={{ ...noBoxView(), stackMode: true, yKeys: [0] }} />);
      await waitFor(() => expect(created).toHaveLength(1));
      expect(dashes()).toEqual([undefined]);
    });

    it("ON: refused when THIS window's document pins exact publication series styles", async () => {
      useApp.setState({ autoSeriesStyles: true });
      const pinned = createFigureDocument({
        id: "pinned",
        name: "Pinned",
        datasetId: DATASET2.id,
        view: noBoxView(),
        publication: { overrides: null, seriesStyles: [{ color: "#3366cc" }, null] },
      });
      render(<BackgroundPlotWindow dataset={DATASET2} view={noBoxView()} document={pinned} />);
      await waitFor(() => expect(created).toHaveLength(1));
      expect(dashes()).toEqual([undefined, undefined]);
    });
  });
});

// Display-only edits (legend hide, series colour) patch the live uPlot instead
// of rebuilding it (lib/uplotLivePaint.ts). Driven through the window's real
// usePlotPayload pipeline, whose per-series maps (colour-by, error bars,
// labels) come back as fresh identities on every style edit.
describe("display-only edits in a background window", () => {
  const liveStroke = (i: number): unknown => {
    const opts = created[0].opts as { series: { stroke?: unknown }[] };
    const v = opts.series[i + 1].stroke; // uPlot index 0 is x
    return typeof v === "function" ? (v as (u: unknown, i: number) => unknown)(null, i + 1) : v;
  };

  it("a series colour change and a legend hide keep the same uPlot; a new channel rebuilds", async () => {
    const base = { ...noBoxView(), yKeys: [0, 1] };
    const { rerender } = render(<BackgroundPlotWindow dataset={DATASET2} view={base} />);
    await waitFor(() => expect(created).toHaveLength(1));
    const start = plots.all.length;

    rerender(<BackgroundPlotWindow dataset={DATASET2} view={{ ...base, seriesStyles: { 0: { color: "#30a0e0" } } }} />);
    await waitFor(() => expect(liveStroke(0)).toBe("#30a0e0"));
    expect(plots.all.length).toBe(start);

    rerender(
      <BackgroundPlotWindow
        dataset={DATASET2}
        view={{ ...base, seriesStyles: { 0: { color: "#30a0e0" } }, hiddenChannels: [1] }}
      />,
    );
    await waitFor(() => expect((created[0].opts as { series: { show?: boolean }[] }).series[2].show).toBe(false));
    expect(plots.all.length).toBe(start);

    rerender(<BackgroundPlotWindow dataset={DATASET2} view={{ ...base, yKeys: [0] }} />);
    // x + one channel, once the narrower payload lands (a plotted-only rebuild may come first).
    await waitFor(() => expect((created.at(-1)!.opts as { series: unknown[] }).series).toHaveLength(2));
    expect(plots.all.length).toBeGreaterThan(start);
  });

  // Pass 23 W1: an Origin graph window of several layers is a spatial page, which no binding rebuilds. The window keeps it
  // (`lib/windowArrangement.ts`), and unfocused it draws THAT page, not the per-channel stack of its sheet.
  describe("a window's own spatial page (pass 23 W1)", () => {
    const panel = (datasetId: string, yKeys: number[], row: number, col: number) =>
      ({ datasetId, xKey: null, yKeys, xLim: [0, 3] as [number, number], yLim: [0, 500] as [number, number], xLog: false, yLog: false, row, col });
    const page = () => spatialComposition([panel("d1", [0], 0, 0), panel("d2", [1], 0, 1), panel("d2", [0], 1, 0)]);
    const stackView = { ...noBoxView(), stackMode: true };

    it("draws one panel per placed layer (3), not one per channel of its sheet (2)", async () => {
      useApp.setState({ datasets: [DATASET, DATASET2], windowArrangements: { w1: { datasetId: "d2", composition: page() as SpatialComposition } } });
      render(<BackgroundPlotWindow dataset={DATASET2} view={stackView} windowId="w1" />);
      await waitFor(() => expect(created).toHaveLength(3));
    });

    it("ignores a page kept for another sheet, and another window's page", async () => {
      useApp.setState({
        datasets: [DATASET, DATASET2],
        windowArrangements: { w1: { datasetId: "d1", composition: page() as SpatialComposition }, w2: { datasetId: "d2", composition: page() as SpatialComposition } },
      });
      render(<BackgroundPlotWindow dataset={DATASET2} view={stackView} windowId="w1" />);
      await waitFor(() => expect(created).toHaveLength(2)); // the plain per-channel stack of DATASET2
    });

    it("a spatial page is not drawn once the window's view is not a stack", async () => {
      useApp.setState({ datasets: [DATASET, DATASET2], windowArrangements: { w1: { datasetId: "d2", composition: page() as SpatialComposition } } });
      render(<BackgroundPlotWindow dataset={DATASET2} view={noBoxView()} windowId="w1" />);
      await waitFor(() => expect(created).toHaveLength(1));
    });
  });
});
