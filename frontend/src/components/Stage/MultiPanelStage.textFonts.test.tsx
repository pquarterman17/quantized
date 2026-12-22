// The legend's and the plot title's font on the LAYOUTS that are not the single plot (#1272 left them undrawn): a facet
// grid and an x-break figure. Screen == export through the same two fields (`PlotView.legendFont` / `titleFont`),
// pinned by the shared wire fixture `tests/fixtures/wire/text_fonts_layouts.json`:
//  - request: the real figure builder's `text_fonts` (size in POINTS = px x 0.75) for the layout;
//  - screen: what the real `MultiPanelStage` draws. A facet panel's title is the one title the grid draws, so it carries
//    the title font (the rich-label plugin's `.u-title` style, read here by running its `init` hook); an x-break figure
//    draws NO title and NO legend on screen, so there is nothing to style and the test says so;
//  - `drawn`: what matplotlib must draw, read by `tests/test_export_text_fonts_layouts.py`.
// Regenerate only after a DELIBERATE rule change:
//   TEXT_FONTS_LAYOUTS_WRITE=1 npx vitest run src/components/Stage/MultiPanelStage.textFonts.test.tsx

import { cleanup, render, waitFor } from "@testing-library/react";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { FigureSpec } from "../../lib/api/figures";
import { createFigureDocument } from "../../lib/figureDocument";
import { buildFigureSpecFromDocument } from "../../lib/figureSpec";
import { defaultPlotView, type PlotView } from "../../lib/plotview";
import { textFontCss, titleBandPx } from "../../lib/textFontCss";
import type { Dataset, DataStruct } from "../../lib/types";
import { useActiveDataset, useApp } from "../../store/useApp";
import RealMultiPanelStage from "./MultiPanelStage";
import { useEffectiveComposition } from "./useEffectiveComposition";

function MultiPanelStage() {
  const active = useActiveDataset();
  return <RealMultiPanelStage composition={useEffectiveComposition(active)} />;
}

interface Hooks { init?: (u: unknown) => void }
interface Made { opts: { title?: string; height: number; plugins?: { hooks?: Hooks }[] } }
const { created, sizes, MockUPlot } = vi.hoisted(() => {
  const created: Made[] = [];
  const sizes: { height: number }[] = [];
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(opts: Made["opts"]) {
      created.push({ opts });
    }
    destroy(): void {}
    setSize(s: { height: number }): void {
      sizes.push(s);
    }
    setScale(): void {}
  }
  return { created, sizes, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));

// A stage REBUILDS its panels when an on-demand plot part lands after the first build (useLazyPlotParts): the tool-dock plugin
// chunk (lib/axisExtrasHook.ts `loadToolPlugins`, wanted by the default tool) is cold in the FIRST stage a worker draws, so that
// stage makes 2 panels, then 2 more, whenever the import finishes, i.e. depending on machine load. Counting `created` against a
// fixed 2 (`waitFor(length).toBe(2)`) flaked under load: a rebuild landing before the first poll left 4 for ever. So the suite
// warms the chunk first (beforeAll: the app's steady state), asserts on the LIVE panels (the last generation) inside the wait, and
// the gate lets one test hold the chunk back to force the late landing deterministically.
const gate = vi.hoisted(() => {
  let settled: Promise<void> = Promise.resolve();
  let release = (): void => {};
  const g = {
    held: false,
    waiting: 0, // loads parked at the gate
    async pass(): Promise<void> {
      if (!g.held) return;
      g.waiting += 1;
      await settled;
    },
    hold(): void { g.held = true; g.waiting = 0; settled = new Promise<void>((r) => { release = r; }); },
    release(): void { g.held = false; release(); },
  };
  return g;
});
vi.mock("../../lib/axisExtrasHook", async (original) => {
  const real = await original<typeof import("../../lib/axisExtrasHook")>();
  return {
    ...real,
    toolPlugins: () => (gate.held ? null : real.toolPlugins()),
    loadToolPlugins: async () => { await gate.pass(); return real.loadToolPlugins(); },
  };
});

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "tests", "fixtures", "wire", "text_fonts_layouts.json");

// ch0 B (x), ch1 level (the facet column), ch2 M, ch3 N: every level has both Y columns, so every panel has a legend.
const ROWS = [
  [0, 0, 1.0, 5.0], [1, 0, 1.5, 4.0], [2, 0, 1.2, 4.5], [3, 0, 1.8, 3.0],
  [0, 1, 3.0, 2.0], [1, 1, 2.5, 2.5], [2, 1, 2.8, 2.2], [3, 1, 2.1, 3.1],
];
const DATA: DataStruct = {
  time: ROWS.map((_, i) => i), values: ROWS, labels: ["B", "level", "M", "N"], units: ["T", "", "emu", "emu"], metadata: {},
};
const DS: Dataset = { id: "d1", name: "fonts.csv", data: DATA };

interface Drawn { size: number | null; bold: boolean; italic: boolean }
const PLAIN: Drawn = { size: null, bold: false, italic: false };
interface Case {
  name: string;
  layout: "facets" | "break";
  view: Partial<PlotView>;
  drawn: { legend: Drawn; title: Drawn };
}
const CASES: Case[] = [
  {
    name: "a facet grid: 16 px bold legend, 24 px italic title",
    layout: "facets",
    view: { xKey: 0, yKeys: [2, 3], facetKey: 1, legendFont: { size: 16, bold: true }, titleFont: { size: 24, italic: true } },
    drawn: { legend: { size: 12, bold: true, italic: false }, title: { size: 18, bold: false, italic: true } },
  },
  {
    name: "a facet grid with no font set",
    layout: "facets",
    view: { xKey: 0, yKeys: [2, 3], facetKey: 1 },
    drawn: { legend: PLAIN, title: PLAIN },
  },
  {
    name: "an x-break figure: 20 px italic legend, 28 px bold title",
    layout: "break",
    view: { xKey: 0, yKeys: [2, 3], legendFont: { size: 20, italic: true }, titleFont: { size: 28, bold: true } },
    drawn: { legend: { size: 15, bold: false, italic: true }, title: { size: 21, bold: true, italic: false } },
  },
];
const BREAK: [number, number][] = [[1.2, 1.8]];

const viewOf = (c: Case): PlotView => ({ ...defaultPlotView(), ...c.view });

/** The request the layout's Export figure sends (the real builder over the real document). */
function request(c: Case): FigureSpec {
  const doc = createFigureDocument({
    id: "w1-doc", name: "Fonts", datasetId: "d1", view: viewOf(c),
    ...(c.layout === "facets" ? { facetKey: 1 } : { axisBreaks: { x: BREAK } }),
  });
  return buildFigureSpecFromDocument(doc, DS, "fonts", { fmt: "svg", style: "default", dpi: 100, title: "A title", xLabel: "", yLabel: "" });
}

/** What the request asks matplotlib to draw. */
function wire(spec: FigureSpec): Case["drawn"] {
  const one = (part: "legend" | "title"): Drawn => {
    const f = spec.text_fonts?.[part];
    return { size: f?.size ?? null, bold: f?.bold === true, italic: f?.italic === true };
  };
  return { legend: one("legend"), title: one("title") };
}

/** A panel title's drawn font: run the plugins' `init` hooks over a fake uPlot root holding a `.u-title`, as uPlot makes it. */
function panelTitleFont(opts: Made["opts"]): Drawn {
  const root = document.createElement("div");
  const el = document.createElement("div");
  el.className = "u-title";
  root.appendChild(el);
  for (const p of opts.plugins ?? []) p.hooks?.init?.({ root, over: document.createElement("div") });
  return {
    size: el.style.fontSize ? (parseFloat(el.style.fontSize) * 3) / 4 : null,
    bold: el.style.fontWeight === "700",
    italic: el.style.fontStyle === "italic",
  };
}

/** The panels the stage is showing now: its last generation (a rebuild creates all `n` together, in one effect). */
const live = (n = 2): Made[] => created.slice(-n);
/** The stage's SETTLED generation: built with the tool-dock plugin chunk (the first build, made while it is still loading, has one plugin
 *  fewer). A check that passes on the first generation says nothing about what the stage ends up showing, and a case whose expectation is
 *  "no font" passes on it at once: wait for this, then read the fonts. */
const landed = (n = 2): boolean => created.length >= n && live(n).every((m) => (m.opts.plugins?.length ?? 0) >= 2);

function stage(c: Case): void {
  const view = viewOf(c);
  const base = {
    datasets: [DS], activeId: "d1", xKey: 0, yKeys: view.yKeys, y2Keys: null, seriesOrder: null, hiddenChannels: [], stackMode: false,
    composition: null, facetKey: null, groupKey: null, seriesStyles: {}, seriesLabels: {}, autoSeriesStyles: false, polarMode: false, statMode: false,
    plotTemplate: "screen", defaultLineWidth: 1.5, defaultTrace: "Line",
    legendFont: view.legendFont, titleFont: view.titleFont,
  };
  if (c.layout === "facets") {
    useApp.setState(base as never);
    useApp.getState().facetByColumn("d1", 1);
    return;
  }
  useApp.setState({
    ...base,
    plotWindows: [{
      id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 0, y: 0, w: 480, h: 360 }, z: 0, winState: "normal",
      bg: "theme", linkGroup: null, pinned: false, view,
      document: createFigureDocument({ id: "fig-w1", name: "w1", datasetId: "d1", view, axisBreaks: { x: BREAK } }),
    }],
    focusedWindowId: "w1",
  } as never);
}

beforeAll(async () => {
  // the chunks a first stage would otherwise wait for are in, whatever the load on the machine
  await Promise.all([(await import("../../lib/axisExtrasHook")).loadToolPlugins(), (await import("../../lib/richLabelsLoader")).richLabelsSettled]);
});
beforeEach(() => {
  created.length = 0;
  sizes.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
});
afterEach(() => {
  gate.release(); // never leave a held chunk to the next test
  vi.unstubAllGlobals();
  useApp.setState({
    plotWindows: [], focusedWindowId: null, composition: null, facetKey: null, legendFont: null, titleFont: null,
  } as never);
});

const FACETS = CASES.filter((c) => c.layout === "facets");
const BROKEN = CASES.filter((c) => c.layout === "break");

describe("legend and plot-title fonts on the facet grid and the x-break figure", () => {
  it.each(CASES)("request: $name", (c) => {
    const spec = request(c);
    expect(wire(spec)).toEqual(c.drawn);
    if (c.layout === "facets") expect(spec.facets?.length).toBe(2);
    else expect(spec.overrides?.x_breaks).toEqual(BREAK);
  });

  it.each(FACETS)("screen: $name", async (c) => {
    stage(c);
    render(<MultiPanelStage />);
    await waitFor(() => {
      expect(landed()).toBe(true);
      // Every panel's title (the facet level) carries the title font, as the export's panel titles do.
      for (const made of live()) expect(panelTitleFont(made.opts)).toEqual(c.drawn.title);
      // A grid panel draws no legend on screen (uPlot's is off, PlotLegend is not mounted): the legend font is export-only here.
      for (const made of live()) expect((made.opts as { legend?: { show?: boolean } }).legend?.show).toBe(false);
    });
  });

  it("forced: a stage built BEFORE the tool plugins land is rebuilt after, and the live panels carry the font", async () => {
    const c = FACETS[0];
    gate.hold();
    stage(c);
    render(<MultiPanelStage />);
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(2)); // built with the plugins pending
    await waitFor(() => expect(gate.waiting).toBeGreaterThan(0)); // the load is parked at the gate
    const before = created.length;
    gate.release(); // the late landing, at the worst moment: after the first build, before any assertion
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(before + 2)); // the rebuild this file used to race against
    // (the old `waitFor(() => expect(created.length).toBe(2))` can never pass now: more than 2 panels were made)
    expect(created.length).toBeGreaterThan(2);
    for (const made of live()) expect(panelTitleFont(made.opts)).toEqual(c.drawn.title);
  });

  it.each(FACETS)("forced, screen: $name, after a late plugin landing, on the generation it settles on", async (c) => {
    gate.hold();
    stage(c);
    render(<MultiPanelStage />);
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(gate.waiting).toBeGreaterThan(0));
    const first = created.length; // the first generation: built while the chunk is parked
    gate.release();
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(first + 2)); // the rebuild
    await waitFor(() => expect(landed()).toBe(true));
    for (const made of live()) expect(panelTitleFont(made.opts)).toEqual(c.drawn.title);
  });

  it("a big title font takes its room from the panel's plot, never from the title band", async () => {
    const c = FACETS[0];
    stage(c);
    render(<MultiPanelStage />);
    const growth = titleBandPx(c.view.titleFont) - titleBandPx(undefined);
    expect(growth).toBeGreaterThan(0);
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(2));
    cleanup();
    created.length = 0;
    stage({ ...c, view: { ...c.view, titleFont: undefined } });
    render(<MultiPanelStage />);
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(2));
    const without = live()[0].opts.height;
    cleanup();
    created.length = 0;
    stage(c);
    render(<MultiPanelStage />);
    await waitFor(() => expect(live()[0]?.opts.height).toBe(without - growth));
  });

  it.each(BROKEN)("screen: $name draws no title and no legend, so there is no font to style", async (c) => {
    stage(c);
    render(<MultiPanelStage />);
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(2));
    for (const made of created) {
      expect(made.opts.title).toBeUndefined();
      expect((made.opts as { legend?: { show?: boolean } }).legend?.show).toBe(false);
    }
  });

  it("the title font's CSS reserves a line as tall as its text", () => {
    expect(textFontCss({ size: 40 }).lineHeight).toBe("50px");
    expect(textFontCss({ size: 10 }).lineHeight).toBe("20px"); // never below the stylesheet's own line
    expect(textFontCss(undefined).lineHeight).toBeUndefined();
    expect(titleBandPx({ size: 40 })).toBe(54);
    expect(titleBandPx(undefined)).toBe(24);
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = { cases: CASES.map((c) => ({ name: c.name, layout: c.layout, request: request(c), drawn: c.drawn })) };
    if (process.env.TEXT_FONTS_LAYOUTS_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
