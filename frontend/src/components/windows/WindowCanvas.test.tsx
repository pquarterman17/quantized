// WindowCanvas is the item-3/4 migration-guarantee boundary: a single
// maximized window renders `PlotStage` alone (no chrome, no extra host div —
// pixel-identical to the pre-MULTI_PLOT_PLAN Stage); ≥2 windows get MDI
// chrome, with the focused frame hosting the full `PlotStage` and every
// other frame hosting a live, non-interactive `BackgroundPlotWindow` (item
// 4's focused-window routing). Also proves the item-4 row-state requirement:
// two windows on the SAME dataset both reflect a live exclusion toggle, with
// no `architecture.test.ts` allowlist change (this file imports only
// `lib/rowstate`'s existing consumers, never `Dataset.excludedRows` raw).
//
// Real uPlot needs a browser canvas/layout engine neither jsdom nor this
// test cares about; the constructor is mocked to a lightweight recorder (the
// MultiPanelStage.test.tsx pattern) so both PlotStage's and
// BackgroundPlotWindow's render effects can run headlessly.

import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createFigureDocument } from "../../lib/figureDocument";
import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import type { DataStruct, Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { resetWindowHydrationForTests, stageWorkspaceRestore } from "../../store/windowHydration";
import WindowCanvas from "./WindowCanvas";

const { plots, created, MockUPlot } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  // `target` is uPlot's own third constructor argument (the host element every
  // call site here passes). Recorded so a test can say WHICH window a plot
  // instance was mounted into, not merely how many exist in total.
  const plots = livePlots<{ opts: unknown; data: unknown; target: unknown }>();
  const created = plots.live;
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(opts: unknown, data: unknown, target?: unknown) {
      plots.add(this, { opts, data, target });
    }
    destroy(): void {
      plots.drop(this);
    }
    setSize(): void {}
    setScale(): void {}
  }
  return { plots, created, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

// Item 17: the document-window content components are the REAL WorksheetPane/
// MapStage the stage tabs mount — far too heavy for a dispatch test (grids,
// canvases, fetches). Stubbed to recorders so the tests assert WHAT the
// canvas mounted and WHICH dataset it was bound to, mirroring the uPlot mock
// above.
vi.mock("../Stage/worksheet/WorksheetPane", () => ({
  default: ({ datasetId }: { datasetId: string }) => (
    <div data-testid="worksheet-pane">sheet:{datasetId}</div>
  ),
}));
vi.mock("../Stage/MapStage", () => ({
  default: ({ dataset }: { dataset?: { id: string } | null }) => (
    <div data-testid="map-stage">map:{dataset?.id ?? "none"}</div>
  ),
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

const win = (over: Partial<PlotWindow> = {}): PlotWindow => ({
  id: "w1",
  kind: "plot",
  title: "",
  datasetId: "d1",
  geometry: { x: 0, y: 0, w: 480, h: 360 },
  z: 0,
  winState: "normal",
  view: defaultPlotView(),
  bg: "theme",
  linkGroup: null,
  pinned: false,
  ...over,
});

// Stubbed for the WHOLE file (not per-test): a fetchPlot promise that
// resolves after a test's own `afterEach` has already unstubbed globals would
// otherwise throw "ResizeObserver is not defined" from a stray PlotViewport
// mount effect, misattributed to whatever test happened to run next.
beforeAll(() => vi.stubGlobal("ResizeObserver", MockResizeObserver));
// Bundle diet slice 13 moved lib/panelwindow + lib/facetGrid out of the eager
// set; the background-window chunk now resolves later under load than
// waitFor's 1 s default, so preload it before the ≥2-window cases.
beforeAll(async () => {
  await import("./BackgroundPlotWindow");
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  created.length = 0;
  plots.all.length = 0;
  useApp.setState({ datasets: [DATASET], activeId: "d1", selectedIds: ["d1"] });
});
afterEach(() => {
  useApp.setState({
    datasets: [],
    activeId: null,
    selectedIds: [],
    plotWindows: [win({ winState: "maximized" })],
    focusedWindowId: "w1",
    // F4.4 review K1: stackMode/composition/facetKey aren't touched by any
    // OTHER test in this file, but the K1 describe block below sets all
    // three -- reset them here too, or they'd leak into whichever test runs
    // next in this file.
    stackMode: false,
    composition: null,
    facetKey: null,
  });
});

describe("WindowCanvas — single maximized window (migration guarantee)", () => {
  it("renders PlotStage alone — no wincanvas host, no plotwin chrome", async () => {
    useApp.setState({ plotWindows: [win({ id: "w1", winState: "maximized" })], focusedWindowId: "w1" });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    expect(container.querySelector(".qzk-wincanvas")).toBeNull();
    expect(container.querySelector(".qzk-plotwin")).toBeNull();
    expect(container.querySelector(".qzk-stage")).not.toBeNull();
    expect(created).toHaveLength(1); // exactly one live plot instance
  });

  it("renders a focused frozen editable figure from its document snapshot", async () => {
    const view = { ...defaultPlotView(), yKeys: [0] };
    const document = createFigureDocument({
      id: "frozen-figure", name: "Saved result", datasetId: null, view,
      data: { mode: "frozen", snapshot: { ...DATA, values: [[91], [92], [93], [94]] } },
    });
    useApp.setState({
      datasets: [], activeId: null,
      plotWindows: [win({ id: "w1", winState: "maximized", datasetId: null, view, document })],
      focusedWindowId: "w1", yKeys: [0],
    });
    render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1));
    expect((created[0].data as (number | null)[][])[1]).toEqual([91, 92, 93, 94]);
    expect(useApp.getState().datasets).toEqual([]); // never masquerades as a worksheet
  });

  it("still reports the stage size (its tab panel's), so the FIRST new window fits the stage", async () => {
    const seen: { el: Element; cb: ResizeObserverCallback }[] = [];
    class CapturingRO {
      constructor(private cb: ResizeObserverCallback) {}
      observe(el: Element): void {
        seen.push({ el, cb: this.cb });
      }
      disconnect(): void {}
    }
    vi.stubGlobal("ResizeObserver", CapturingRO);
    try {
      useApp.setState({ plotWindows: [win({ id: "w1", winState: "maximized" })], focusedWindowId: "w1", plotCanvasBounds: null });
      const { unmount } = render(
        <div id="qz-stage-panel">
          <WindowCanvas />
        </div>,
      );
      const panel = document.getElementById("qz-stage-panel")!;
      const hit = seen.find((s) => s.el === panel);
      expect(hit, "the stage panel is observed").toBeDefined();
      act(() => hit!.cb([{ contentRect: { width: 640.4, height: 480 } } as ResizeObserverEntry], {} as ResizeObserver));
      expect(useApp.getState().plotCanvasBounds).toEqual({ width: 640, height: 480 });
      unmount();
      expect(useApp.getState().plotCanvasBounds).toBeNull();
    } finally {
      vi.stubGlobal("ResizeObserver", MockResizeObserver);
    }
  });
});

describe("WindowCanvas — ≥2 windows (MDI chrome + focused-window routing)", () => {
  it("renders one PlotWindowFrame per window; only the focused one hosts the full PlotStage", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2), { timeout: 5000 }); // one uPlot per window
    const frames = container.querySelectorAll(".qzk-plotwin");
    expect(frames).toHaveLength(2);
    // Exactly one frame carries the "focused" highlight class + the full
    // PlotStage chrome (.qzk-stage); the toolbar (focused-only chrome) also
    // appears exactly once.
    expect(container.querySelectorAll(".qzk-plotwin.focused")).toHaveLength(1);
    expect(container.querySelectorAll(".qzk-stage")).toHaveLength(1);
  });

  it("row-state proof: two windows on the SAME dataset both reflect a live exclusion toggle", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    const start = plots.all.length;

    useApp.getState().toggleRowExcluded("d1", 0);

    // Both PlotViewport instances rebuild ONCE, from the new `dropped` set.
    // Since the 2026-09-29 perf audit usePlotPayload's fetch effect keys on
    // the dataset's `data`, not the `active` reference the toggle replaces, so
    // an exclusion toggle no longer re-fetches (it used to cost a second
    // rebuild per window): 2 windows × 1 rebuild = 2 more builds. What
    // matters for the row-state proof is that EVERY rebuild after the toggle
    // reflects it in EVERY window, which the loop below checks.
    await waitFor(() => expect(plots.all.length).toBe(start + 2));
    const latest = plots.all.slice(start);
    expect(latest.length).toBeGreaterThanOrEqual(2); // at least one per window
    for (const c of latest) {
      const data = c.data as (number | null)[][];
      expect(data[1][0]).toBeUndefined(); // row 0 dropped in every window's payload (undefined: the line joins across it)
    }
  });

  it("shows one shared row brush in focused and background source plots", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    const start = plots.all.length;
    act(() => useApp.getState().setRowSelection([1]));
    await waitFor(() => expect(plots.all.length).toBe(start + 2));
    for (const plot of plots.all.slice(start)) {
      const data = plot.data as (number | null)[][];
      expect(data).toHaveLength(3); // x, source series, selected-points companion
      expect(data[2]).toEqual([null, 20, null, null]);
    }
  });

  it("an unbound (removed-dataset) background window shows its empty state, not a crash", async () => {
    useApp.setState({
      plotWindows: [
        win({ id: "w1", winState: "normal", datasetId: "d1" }),
        win({ id: "w2", winState: "normal", datasetId: null }),
      ],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1)); // only the focused (bound) window plots
    expect(container.textContent).toContain("No dataset");
  });

  it("ORIGIN_FILE_DECODE_PLAN #38: fetches full data for a background window's pending dataset", async () => {
    const pendingDs: Dataset = {
      id: "d2",
      name: "lazy",
      data: { time: [0, 1], values: [[1], [2]], labels: ["a"], units: [""], metadata: {} },
      pending: { kind: "path", path: "/p.opj", bookId: "Book2", rows: 999, cols: 1 },
    };
    useApp.setState({ datasets: [DATASET, pendingDs] });
    const spy = vi.spyOn(useApp.getState(), "ensureBookData").mockImplementation(() => {});
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal", datasetId: "d2" })],
      focusedWindowId: "w1",
    });
    render(<WindowCanvas />);
    await waitFor(() => expect(spy).toHaveBeenCalledWith("d2"));
  });

  it("item 15: a background window whose view carries polarMode renders the polar core, not an XY plot", async () => {
    useApp.setState({
      plotWindows: [
        win({ id: "w1", winState: "normal" }),
        win({ id: "w2", winState: "normal", view: { ...defaultPlotView(), polarMode: true } }),
      ],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    // Only the focused XY window builds a uPlot instance; w2's polar mode is
    // Canvas2D. (The live singleton polarMode stays false throughout — w2
    // renders from its OWN view.) w2's BackgroundPlotWindow is its own
    // lazy() seam (UX-003: lazyRegion) — wait on its painted canvas rather
    // than a fixed sleep.
    await waitFor(() => expect(created.length).toBe(1));
    const frames = container.querySelectorAll(".qzk-plotwin");
    await waitFor(() => expect(frames[1]!.querySelector("canvas")).not.toBeNull()); // w2's polar canvas
    expect(created).toHaveLength(1);
    expect(useApp.getState().polarMode).toBe(false);
    expect(frames[0]!.querySelector("canvas")).toBeNull(); // w1 is XY (mocked uPlot adds no DOM)
  });

  it("shows a rows/channel-count badge (item 10, points first) for a window bound to a live dataset", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    expect(container.textContent).toContain("4 pts · 1 ch");
  });
});

describe("WindowCanvas — cross-window link groups (item 13)", () => {
  type SyncOpts = {
    cursor: { sync?: { key: string } };
    hooks?: { setScale?: unknown[]; setSelect?: unknown[] };
  };

  it("same-group windows get the SAME uPlot cursor-sync key + an x-range sync hook — focused AND background alike", async () => {
    useApp.setState({
      plotWindows: [
        win({ id: "w1", winState: "normal", linkGroup: 1 }),
        win({ id: "w2", winState: "normal", linkGroup: 1 }),
      ],
      focusedWindowId: "w1",
    });
    render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    for (const c of created) {
      const opts = c.opts as SyncOpts;
      expect(opts.cursor.sync?.key).toBe("qz-win-link-1");
      expect(opts.hooks?.setScale).toHaveLength(1);
      // buildOpts's own setSelect hook is APPENDED to, never clobbered.
      expect(opts.hooks?.setSelect).toHaveLength(1);
    }
  });

  it("windows in DIFFERENT groups get different sync keys (no cross-group coupling)", async () => {
    useApp.setState({
      plotWindows: [
        win({ id: "w1", winState: "normal", linkGroup: 1 }),
        win({ id: "w2", winState: "normal", linkGroup: 2 }),
      ],
      focusedWindowId: "w1",
    });
    render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    const keys = created.map((c) => (c.opts as SyncOpts).cursor.sync?.key);
    expect(keys).toContain("qz-win-link-1");
    expect(keys).toContain("qz-win-link-2");
  });

  it("unlinked windows get NO sync patch at all — linking is opt-in, never automatic same-dataset coupling", async () => {
    // Both windows show the SAME dataset (d1) yet stay unsynced: the owner
    // decision pinned in MULTI_PLOT_PLAN's "Key decisions".
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    for (const c of created) {
      const opts = c.opts as SyncOpts;
      expect(opts.cursor.sync).toBeUndefined();
      expect(opts.hooks?.setScale).toBeUndefined();
    }
  });
});

// Item 14 — jsdom DnD harness (the FolderRow.test.tsx pattern): hand-built
// events with a stub dataTransfer + explicit client coordinates.
function datasetTransfer(id: string) {
  return {
    types: ["application/x-qz-dataset"], // DATASET_DND (Library/dnd.ts)
    getData: (t: string) => (t === "application/x-qz-dataset" ? id : ""),
    setData: () => {},
  };
}

function fireDrag(
  el: Element,
  type: "dragover" | "dragleave" | "drop",
  dataTransfer: unknown,
  at: { x: number; y: number } = { x: 0, y: 0 },
) {
  const evt = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(evt, "clientX", { value: at.x, configurable: true });
  Object.defineProperty(evt, "clientY", { value: at.y, configurable: true });
  Object.defineProperty(evt, "dataTransfer", { value: dataTransfer, configurable: true });
  fireEvent(el, evt);
}

describe("WindowCanvas — item 14 (drop a dataset onto empty canvas = new window)", () => {
  it("a dataset drop on the canvas background creates + focuses a new window at the drop point", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
      // The mock RO never reports bounds; pin a roomy stage so this drop point is
      // clear of clamping (the unreported-bounds fallback now follows the viewport, UX audit 10 lane E).
      plotCanvasBounds: { width: 1200, height: 800 },
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    const host = container.querySelector(".qzk-wincanvas-frames")!;
    // jsdom rects are all zeros, so client coords ARE canvas coords.
    fireDrag(host, "drop", datasetTransfer("d1"), { x: 200, y: 150 });
    const s = useApp.getState();
    expect(s.plotWindows).toHaveLength(3);
    const dropped = s.plotWindows.find((w) => !["w1", "w2"].includes(w.id))!;
    expect(dropped.datasetId).toBe("d1");
    expect(dropped.geometry).toMatchObject({ x: 200, y: 150 });
    expect(s.focusedWindowId).toBe(dropped.id); // drop-created windows focus immediately
  });

  it("highlights the canvas during a dataset dragover and clears it on dragleave", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    const host = container.querySelector(".qzk-wincanvas-frames")!;
    fireDrag(host, "dragover", datasetTransfer("d1"));
    expect(host).toHaveClass("dropping");
    fireDrag(host, "dragleave", datasetTransfer("d1"));
    expect(host).not.toHaveClass("dropping");
    // An unrelated drag type never lights it up.
    fireDrag(host, "dragover", { types: ["Files"], getData: () => "", setData: () => {} });
    expect(host).not.toHaveClass("dropping");
  });

  it("a drop on a FRAME rebinds that window and does NOT also create a canvas window", async () => {
    const d2: Dataset = { id: "d2", name: "ds2", data: DATA };
    useApp.setState({
      datasets: [DATASET, d2],
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    const frames = container.querySelectorAll(".qzk-plotwin");
    const background = frames[1]!; // w2's frame (render order follows plotWindows)
    fireDrag(background, "drop", datasetTransfer("d2"), { x: 10, y: 10 });
    const s = useApp.getState();
    expect(s.plotWindows).toHaveLength(2); // stopPropagation — no new window
    expect(s.plotWindows.find((w) => w.id === "w2")?.datasetId).toBe("d2"); // rebound instead
    expect(s.focusedWindowId).toBe("w1");
  });
});

describe("WindowCanvas — minimized windows (item 8)", () => {
  it("a minimized window renders NEITHER a frame NOR a live plot — only a strip entry", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "minimized" })],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1)); // only w1 (visible) plots — w2 fully unmounted
    const frames = container.querySelectorAll(".qzk-plotwin");
    expect(frames).toHaveLength(1); // no frame at all for the minimized window
    const strip = container.querySelector(".qzk-winstrip");
    expect(strip).not.toBeNull();
    expect(strip!.querySelectorAll(".qzk-winstrip-item")).toHaveLength(1);
  });

  it("clicking a strip entry restores + focuses that window", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "minimized" })],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1));
    const item = container.querySelector(".qzk-winstrip-item") as HTMLButtonElement;
    item.click();
    const s = useApp.getState();
    expect(s.plotWindows.find((w) => w.id === "w2")?.winState).toBe("normal");
    expect(s.focusedWindowId).toBe("w2");
  });

  it("no strip renders when nothing is minimized", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    expect(container.querySelector(".qzk-winstrip")).toBeNull();
  });
});

describe("WindowCanvas — item 17 (worksheet/map document windows)", () => {
  it("dispatches kind:'worksheet' to WorksheetPane bound to the WINDOW's dataset, with the ▦ badge", async () => {
    useApp.setState({
      plotWindows: [
        win({ id: "w1", winState: "normal" }),
        win({ id: "ws1", kind: "worksheet", winState: "normal" }),
      ],
      focusedWindowId: "w1",
    });
    const { container, findByTestId } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1)); // only the plot window builds a uPlot
    // WorksheetPane is a dynamic import (bundle-size headroom recovery), so its
    // mock resolves through a microtask — findByTestId retries until it does.
    expect((await findByTestId("worksheet-pane")).textContent).toBe("sheet:d1");
    expect(container.textContent).toContain("▦ sheet"); // the kind badge (glyph, never emoji)
  });

  it("dispatches kind:'map' to MapStage with the window's dataset, with the ▩ badge", async () => {
    useApp.setState({
      plotWindows: [
        win({ id: "w1", winState: "normal" }),
        win({ id: "m1", kind: "map", winState: "normal" }),
      ],
      focusedWindowId: "w1",
    });
    const { container, findByTestId } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1));
    // MapStage is a dynamic import (bundle-size headroom recovery), so its
    // mock resolves through a microtask — findByTestId retries until it does.
    expect((await findByTestId("map-stage")).textContent).toBe("map:d1");
    expect(container.textContent).toContain("▩ map");
  });

  it("a document window whose dataset was removed shows the decision-#4 empty state, not a crash", async () => {
    useApp.setState({
      plotWindows: [
        win({ id: "w1", winState: "normal" }),
        win({ id: "ws1", kind: "worksheet", winState: "normal", datasetId: null }),
      ],
      focusedWindowId: "w1",
    });
    const { container, queryByTestId } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1));
    expect(queryByTestId("worksheet-pane")).toBeNull(); // nothing to mount
    expect(container.textContent).toContain("No dataset");
  });

  it("chrome gating: a document frame keeps close but has NO link (⧟) / pin (⚲) / bg (◐) buttons", async () => {
    useApp.setState({
      plotWindows: [
        win({ id: "w1", winState: "normal" }),
        win({ id: "ws1", kind: "worksheet", winState: "normal" }),
      ],
      focusedWindowId: "w1",
    });
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1));
    const frames = container.querySelectorAll(".qzk-plotwin");
    const [plotFrame, wsFrame] = [frames[0]!, frames[1]!]; // render order follows plotWindows
    expect(wsFrame.querySelector(".qzk-plotwin-close")).not.toBeNull();
    expect(wsFrame.querySelector(".qzk-plotwin-link")).toBeNull();
    expect(wsFrame.querySelector(".qzk-plotwin-pin")).toBeNull();
    expect(wsFrame.querySelector(".qzk-plotwin-bg")).toBeNull();
    // … while the plot frame keeps all of them (tightened, not removed).
    expect(plotFrame.querySelector(".qzk-plotwin-link")).not.toBeNull();
    expect(plotFrame.querySelector(".qzk-plotwin-pin")).not.toBeNull();
    expect(plotFrame.querySelector(".qzk-plotwin-bg")).not.toBeNull();
  });
});

// P3.4 slice 4 (docs/performance_envelope.md finding 10): the render-layer
// half of store/windowHydration.ts's contract — that module's own test file
// covers the pure queue/scheduler; these prove WindowCanvas actually wires
// it (placeholder gate + the focus force-hydrate effect). rAF is stubbed to
// a manually-steppable queue, same discipline as PlotWindowFrame.test.tsx.
describe("WindowCanvas — P3.4 slice 4 (staged workspace-restore hydration)", () => {
  let frameQueue: FrameRequestCallback[] = [];
  function stepFrame() {
    const cb = frameQueue.shift();
    if (cb) cb(0);
  }

  beforeEach(() => {
    resetWindowHydrationForTests();
    frameQueue = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      frameQueue.push(cb);
      return frameQueue.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      frameQueue = [];
    });
  });
  afterEach(() => {
    resetWindowHydrationForTests();
  });

  it("a staged (non-active) window renders a placeholder, not a live uPlot, until its drain turn", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    stageWorkspaceRestore(useApp.getState().plotWindows, "w1");
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1)); // only the active window mounts real content
    expect(container.querySelector(".qzk-plotwin-placeholder")).not.toBeNull();

    stepFrame(); // w2's drain turn
    await waitFor(() => expect(created.length).toBe(2));
    expect(container.querySelector(".qzk-plotwin-placeholder")).toBeNull();
  });

  it("an ordinary (unstaged) restore never shows a placeholder — staging is opt-in, not a heuristic", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    // Deliberately no stageWorkspaceRestore call — the ordinary interactive
    // path (and every OTHER test in this file).
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(2));
    expect(container.querySelector(".qzk-plotwin-placeholder")).toBeNull();
  });

  it("focusing a placeholder window force-hydrates it immediately — no drain frame needed", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "normal" }), win({ id: "w2", winState: "normal" })],
      focusedWindowId: "w1",
    });
    stageWorkspaceRestore(useApp.getState().plotWindows, "w1");
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1));
    const start = plots.all.length;

    const frames = container.querySelectorAll(".qzk-plotwin");
    fireEvent.pointerDown(frames[1]!, { clientX: 5, clientY: 5, button: 0 }); // still-placeholder w2
    await waitFor(() => expect(useApp.getState().focusedWindowId).toBe("w2"));
    // A focus swap ALSO swaps w1 from PlotStage to BackgroundPlotWindow
    // (pre-existing behavior, unrelated to staging: they're different
    // component types in the same slot, so React tears down + rebuilds
    // w1's uPlot instance too) — so this is 2 more builds: w1's swap-away
    // rebuild + w2's placeholder -> real content, NOT a 2nd create
    // for w2 alone. The point this proves is TIMING, not the total count:
    // w2's create happens in the SAME waitFor, with zero stepFrame() calls.
    await waitFor(() => expect(plots.all.length).toBeGreaterThanOrEqual(start + 2));
    expect(created).toHaveLength(2); // one live plot per window
    expect(frameQueue).toHaveLength(0); // force-hydrate dequeued it — nothing left scheduled for w2
  });

  it("closing a window mid-stage prunes it — a later drain frame is harmless, not a crash", async () => {
    useApp.setState({
      plotWindows: [
        win({ id: "w1", winState: "normal" }),
        win({ id: "w2", winState: "normal" }),
        win({ id: "w3", winState: "normal" }),
      ],
      focusedWindowId: "w1",
    });
    stageWorkspaceRestore(useApp.getState().plotWindows, "w1"); // stages w2, w3 (z-tied, w2 first)
    const { container } = render(<WindowCanvas />);
    await waitFor(() => expect(created.length).toBe(1));

    useApp.getState().closeWindow("w2"); // closed before its drain turn
    // WindowCanvas's own `plotWindows` effect prunes the closed id — by the
    // time `waitFor` resolves, React has flushed that effect, so the ALREADY
    // -scheduled frame below fires against the pruned queue (just "w3").
    await waitFor(() => expect(useApp.getState().plotWindows).toHaveLength(2));

    stepFrame(); // drains w3 (the pruned queue's only remaining id)
    stepFrame(); // nothing left scheduled — must be harmless, not a crash
    await waitFor(() => expect(created.length).toBe(2)); // w1 (active) + w3 — never a stray 3rd
    expect(container.querySelectorAll(".qzk-plotwin-placeholder")).toHaveLength(0);
  });
});

// FIGURE_AUTHORING_WORKFLOW_PLAN F4.4 review round K1: PlotStage.tsx's own
// MultiPanelStage mount gate used to read the EPHEMERAL `s.composition`
// directly -- exactly the field a restore/focus-switch nulls out, leaving
// only the durable `facetKey` binding behind. Every earlier F4.4 test
// rendered `MultiPanelStage` directly, which never exercises PlotStage's OWN
// gate at all -- this is the actual headline scenario: a restored 1-channel
// facet must still mount the grid, not silently degrade to a plain single
// plot. `WindowCanvas` (not `PlotStage` directly, which this suite's own
// sibling file documents as too heavy to mount standalone) is the
// established real-render harness that already exercises PlotStage's full
// tree with the SAME uPlot-mock/ResizeObserver-stub setup this file's other
// describes use.
describe("WindowCanvas — restored facet with <2 plotted channels mounts the grid (F4.4 review K1)", () => {
  it("PlotStage mounts MultiPanelStage's facet grid from facetKey ALONE — composition null, only 1 plotted channel", async () => {
    useApp.setState({
      plotWindows: [win({ id: "w1", winState: "maximized" })],
      focusedWindowId: "w1",
      stackMode: true,
      // Exactly what a workspace reopen / focus switch leaves behind: the
      // immediate render cache is gone, only the durable binding remains.
      composition: null,
      facetKey: 0, // facet by DATASET's own (only) column, "a"
      yKeys: null, // -> plotted.length === 1 (the OLD gate's failure mode)
    });
    const { container } = render(<WindowCanvas />);
    // "a" has 4 distinct values (10/20/30/40) -> 4 facet panels -> 4 uPlot
    // instances. The pre-fix gate rendered the plain single-plot path
    // instead (1 uPlot instance, no facet grid at all).
    await waitFor(() => expect(created.length).toBe(4));
    // Still the single-maximized-window path (never PlotWindowFrame chrome).
    expect(container.querySelector(".qzk-plotwin")).toBeNull();
    expect(container.querySelector(".qzk-stage")).not.toBeNull();
  });
});

// BUG-012 review F5. BUG-012 made the FOCUSED window rebuild a paneled break
// from its document; `BackgroundPlotWindow` kept its own local gate, which
// had no break clause and only ever built the FACET half of the durable
// fallback. So a workspace reopened with several break figures drew the break
// in one window and BUG-012's original symptom -- one continuous line -- in
// every other one, and which window that was changed as focus moved. Both
// sides now derive through `lib/facet.durableComposition` and mount through
// the shared `multiPanelShowing`, so this asserts the UNFOCUSED window panels
// too. Same harness as the K1 block above.
describe("WindowCanvas — a reopened break panels in BACKGROUND windows too (BUG-012 review F5)", () => {
  it("two windows reopened with saved x-breaks: BOTH render one uPlot per segment, stackMode off", async () => {
    const withBreak = (id: string): PlotWindow => {
      const w = win({ id, winState: "normal" });
      return {
        ...w,
        document: createFigureDocument({
          id: `fig-${id}`,
          name: id,
          datasetId: "d1",
          view: w.view,
          // x = 0,1 | 2,3 (the dataset's `.time`) -> two panels per window.
          axisBreaks: { x: [[1, 2]] },
        }),
      };
    };
    useApp.setState({
      plotWindows: [withBreak("w1"), withBreak("w2")],
      focusedWindowId: "w1",
      // Exactly a reopen: no live render cache, and the stack toggle is OFF.
      composition: null,
      facetKey: null,
      stackMode: false,
    });
    const { container } = render(<WindowCanvas />);
    // 2 panels in the focused window + 2 in the background one. Before the
    // fix this settled at 3 (the background window drew a single plain plot).
    await waitFor(() => expect(created.length).toBe(4));
    // Round 3, NIT 10: the total alone would also pass if a regression moved
    // a panel from one window to the other, which is exactly the asymmetry
    // F5 is about. Assert the count PER FRAME instead.
    const frames = [...container.querySelectorAll(".qzk-plotwin")];
    expect(frames).toHaveLength(2);
    const perFrame = frames.map(
      (frame) => created.filter((c) => frame.contains(c.target as Node)).length,
    );
    expect(perFrame).toEqual([2, 2]);
  });
});
