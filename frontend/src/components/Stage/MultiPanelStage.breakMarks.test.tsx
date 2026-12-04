// Plan item 31 residue: a colour-by series, a size-by series and the excluded rows drawn grey, on the panels of an
// AXIS BREAK, on screen and in the export. The break is the user's (`breakAtGaps`), the panels are `MultiPanelStage`'s
// own and the figure is the Stage's own export (`buildStageFigureSpec`). Expected values are worked out by hand from the
// sheet below, never from the code under test. Screen and export are pinned together as
// `tests/fixtures/wire/break_marks.json` (Python half: `tests/test_export_break_marks.py`).
//
// Regenerate only after a DELIBERATE rule change:
//   BREAK_MARKS_FIXTURE_WRITE=1 npx vitest run src/components/Stage/MultiPanelStage.breakMarks.test.tsx
import { sizeLegendEntries } from "../../lib/sizescatter";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ColorScatterSpec } from "../../lib/colorscatter";
import { createFigureDocument } from "../../lib/figureDocument";
import { withExcludedGhosts } from "../../lib/excludedRowsExport";
import { buildStageFigureSpec } from "../../lib/figureSpecStage";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset, SeriesStyle } from "../../lib/types";
import { useActiveDataset, useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";
import { useEffectiveComposition } from "./useEffectiveComposition";

const { created, scatter, MockUPlot } = vi.hoisted(() => {
  const created: { x: number[]; ys: (number | null)[][]; specs: Map<number, ColorScatterSpec> | null }[] = [];
  const scatter: { last: Map<number, ColorScatterSpec> | null } = { last: null };
  class MockUPlot {
    scales = { x: { min: 0, max: 1 } };
    constructor(_opts: unknown, data: unknown[][]) {
      created.push({ x: data[0] as number[], ys: data.slice(1) as (number | null)[][], specs: scatter.last });
      scatter.last = null;
    }
    destroy(): void {}
    setSize(): void {}
    setScale(): void {}
  }
  return { created, scatter, MockUPlot };
});
vi.mock("uplot", () => ({ default: MockUPlot }));
vi.mock("../../lib/uplotOverlays", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/uplotOverlays")>();
  return {
    ...real,
    colorScatterPlugin: (specs: Map<number, ColorScatterSpec>) => {
      scatter.last = specs;
      return real.colorScatterPlugin(specs);
    },
  };
});

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "tests", "fixtures", "wire", "break_marks.json");
const N = 12;
const EXCLUDED = 3;
/** x = row, with a gap after row 5 (x jumps by 100); y = 2 * row + 1; colour column c = 10 * row; size column s = 5 * (row % 3). */
const xOf = (r: number) => (r < 6 ? r : r + 100);
const sheet = (): Dataset => ({
  id: "d1", name: "sheet", excludedRows: [EXCLUDED],
  data: {
    time: Array.from({ length: N }, (_v, r) => xOf(r)),
    values: Array.from({ length: N }, (_v, r) => [2 * r + 1, 10 * r, 5 * (r % 3)]),
    labels: ["y", "c", "s"], units: ["", "", ""], metadata: {},
  },
});

function Arranged() {
  const active = useActiveDataset();
  return <MultiPanelStage composition={useEffectiveComposition(active)} />;
}

function setup(style: SeriesStyle, opts: { grey?: boolean; ds?: Dataset; breaks?: [number, number][] } = {}): void {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [opts.ds ?? sheet()], activeId: "d1", xKey: null, yKeys: [0], stackMode: false, history: [], future: [],
    excludedDisplay: opts.grey ? "grey" : "hide", seriesStyles: { 0: style },
    plotWindows: [{
      id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 0, y: 0, w: 480, h: 360 }, z: 0, winState: "normal",
      bg: "theme", linkGroup: null, pinned: false, view: defaultPlotView(),
      document: createFigureDocument({ id: "fig-w1", name: "w1", datasetId: "d1", view: defaultPlotView() }),
    }],
    focusedWindowId: "w1",
  });
  useApp.getState().breakAtGaps("d1", opts.breaks ?? [[5, 105]]);
}

beforeEach(() => {
  created.length = 0;
  scatter.last = null;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(cleanup);

const exportSpec = (grey = false) => buildStageFigureSpec(useApp.getState, useApp.getState().datasets[0], "break", { fmt: "svg", style: "default", dpi: 100, title: "", xLabel: "", yLabel: "", ...(grey ? { greyExcluded: withExcludedGhosts } : {}) });
const last = (n: number) => created.slice(-n);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const MARKED: SeriesStyle = { color: "#336699", colorBy: 1, sizeBy: 2 };
/** The analysis view's rows on each side of the gap (row 3 is excluded), by hand. */
const LEFT = [0, 1, 2, 4, 5];
const RIGHT = [6, 7, 8, 9, 10, 11];
const sizeOf = (r: number) => 3 + ((5 * (r % 3)) / 10) * 11; // [3, 14] px over the size column's range 0..10

describe("axis break: colour-by and size-by", () => {
  it("each panel's points carry their own rows' colour value and diameter, over ONE scale for the whole row", async () => {
    setup(MARKED);
    render(<Arranged />);
    await waitFor(() => expect(last(2).every((p) => p.specs?.get(1)?.diam)).toBe(true));
    const [left, right] = last(2).map((p) => p.specs?.get(1) as ColorScatterSpec);
    expect(last(2).map((p) => p.x)).toEqual([LEFT.map(xOf), RIGHT.map(xOf)]);
    expect(left.z).toEqual(LEFT.map((r) => 10 * r));
    expect(right.z).toEqual(RIGHT.map((r) => 10 * r));
    // one scale: the extremes of the WHOLE analysis view (rows 0 and 11), not each panel's own
    for (const s of [left, right]) expect([s.lo, s.hi, s.channel]).toEqual([0, 110, 1]);
    expect(left.diam).toEqual(LEFT.map(sizeOf));
    expect(right.diam).toEqual(RIGHT.map(sizeOf));
    // the size key is drawn ONCE, on the last panel, where the export puts its one legend (pass 19 C1)
    expect(left.size).toBeUndefined();
    expect(sizeLegendEntries([left])).toEqual([]); // what the canvas draws the key from
    expect(sizeLegendEntries([right])).toHaveLength(1);
    expect([right.size?.lo, right.size?.hi, right.size?.channel]).toEqual([0, 10, 2]);
  });

  it("a size-only series draws flat bubbles in its own stroke", async () => {
    setup({ color: "#336699", sizeBy: 2 });
    render(<Arranged />);
    await waitFor(() => expect(last(2).every((p) => p.specs?.get(1)?.diam)).toBe(true));
    const [left] = last(2).map((p) => p.specs?.get(1) as ColorScatterSpec);
    expect(left.flat).toBe(true);
    expect(left.diam).toEqual(LEFT.map(sizeOf));
  });

  it("no colour-by or size-by: the panels draw plain, as before", async () => {
    setup({ color: "#336699" });
    render(<Arranged />);
    await settle();
    expect(created.length).toBeGreaterThanOrEqual(2);
    expect(created.every((p) => p.specs === null)).toBe(true);
  });

  it("the export request carries the same z and size columns over the same rows", () => {
    setup(MARKED);
    const spec = exportSpec();
    const wire = spec.series_styles?.[0] as { color_by?: number[]; size_by?: number[] };
    expect(spec.overrides?.x_breaks).toEqual([[5, 105]]);
    expect(spec.dataset.time).toEqual([...LEFT, ...RIGHT].map(xOf));
    expect(spec.dataset.values.map((row) => row[1])).toEqual([...LEFT, ...RIGHT].map((r) => 10 * r));
    expect(wire.color_by).toBe(1);
    expect(wire.size_by).toBe(2);
  });
});

describe("axis break: excluded rows drawn grey", () => {
  it("each panel keeps its excluded row as a muted companion at its own x, nothing else moves", async () => {
    setup({ color: "#336699" }, { grey: true });
    render(<Arranged />);
    await waitFor(() => expect(last(2).some((p) => p.ys.length === 2)).toBe(true));
    const [left, right] = last(2);
    expect(left.x).toEqual([0, 1, 2, 3, 4, 5]);
    expect(left.ys[0]).toEqual([1, 3, 5, undefined, 9, 11]); // the kept series blanks the excluded row
    expect(left.ys[1]).toEqual([null, null, null, 7, null, null]); // its companion holds only that row
    expect(right.x).toEqual(RIGHT.map(xOf));
    expect(right.ys).toHaveLength(1); // no excluded row on this side: the panel is unchanged
  });

  it("hide mode keeps the panels exactly as before", async () => {
    setup({ color: "#336699" });
    render(<Arranged />);
    await settle();
    expect(last(2).every((p) => p.ys.length === 1)).toBe(true);
    expect(last(2)[0].x).toEqual(LEFT.map(xOf));
  });

  it("the grey export request carries the excluded row as a ghost channel at its own x", () => {
    setup({ color: "#336699" }, { grey: true });
    const spec = exportSpec(true);
    expect(spec.y_keys).toEqual([0, 3]);
    expect(spec.dataset.labels[3]).toBe("y (excluded)");
    const at = spec.dataset.time.indexOf(3);
    expect(spec.dataset.values[at][3]).toBe(7);
  });
});

/** A sheet whose MIDDLE x segment is excluded whole: three segments, two analysis panels. y = 2 * row + 1. */
const GAPPED_X = [0, 1, 2, 10, 11, 12, 100, 101, 102];
const gapped = (): Dataset => ({
  id: "d1", name: "gapped", excludedRows: [3, 4, 5],
  data: { time: GAPPED_X, values: GAPPED_X.map((_x, r) => [2 * r + 1]), labels: ["y"], units: [""], metadata: {} },
});
const GAPS: [number, number][] = [[5, 8], [50, 60]];

describe("axis break: a segment whose every row is excluded (grey)", () => {
  it("is a panel of its own, holding only its excluded rows, as the export's partition is", async () => {
    setup({ color: "#336699" }, { grey: true, ds: gapped(), breaks: GAPS });
    render(<Arranged />);
    await waitFor(() => expect(last(3).filter((p) => p.ys.length === 2).length).toBeGreaterThan(0));
    const [a, b, c] = last(3);
    expect([a.x, b.x, c.x]).toEqual([[0, 1, 2], [10, 11, 12], [100, 101, 102]]);
    expect(b.ys[0]).toEqual([undefined, undefined, undefined]); // nothing kept in it
    expect(b.ys[1]).toEqual([7, 9, 11]); // its rows 3-5, by hand: y = 2 * row + 1
    expect(a.ys[0]).toEqual([1, 3, 5]);
    expect(c.ys[0]).toEqual([13, 15, 17]);
  });

  it("hide mode keeps the two analysis panels", async () => {
    setup({ color: "#336699" }, { ds: gapped(), breaks: GAPS });
    render(<Arranged />);
    await settle();
    expect(last(2).map((p) => p.x)).toEqual([[0, 1, 2], [100, 101, 102]]);
  });
});

describe("the wire fixture", () => {
  it("pins the screen's points and the export request together (the backend half renders the request)", async () => {
    const cases = [];
    const defs: [string, SeriesStyle, boolean][] = [
      ["colour-by and size-by over an axis break, row 3 excluded", MARKED, false],
      ["size-by only", { color: "#336699", sizeBy: 2 }, false],
      ["colour-by only", { color: "#336699", colorBy: 1 }, false],
    ];
    for (const [name, style, grey] of defs) {
      created.length = 0;
      setup(style, { grey });
      const view = render(<Arranged />);
      await waitFor(() => expect(last(2).every((p) => p.specs?.get(1))).toBe(true));
      const panels = last(2).map((c) => {
        const spec = c.specs?.get(1) as ColorScatterSpec;
        return { x: c.x, z: spec.flat ? null : spec.z, lo: spec.flat ? null : spec.lo, hi: spec.flat ? null : spec.hi, diam: spec.diam ?? null };
      });
      cases.push({ name, request: exportSpec(), screen: { panels } });
      view.unmount();
    }
    // the all-excluded segment: screen panels (kept series, companion) beside the grey export request
    created.length = 0;
    setup({ color: "#336699" }, { grey: true, ds: gapped(), breaks: GAPS });
    const view = render(<Arranged />);
    await waitFor(() => expect(last(3).filter((p) => p.ys.length === 2).length).toBeGreaterThan(0));
    const grey = [{
      name: "an axis break whose middle segment is excluded whole, rows 4-6 of 9",
      request: { ...exportSpec(true), fmt: "svg" },
      screen: { panels: last(3).map((p) => ({ x: p.x, kept: p.ys[0], ghost: p.ys[1] ?? null })) },
    }];
    view.unmount();
    const now = JSON.parse(JSON.stringify({ cases, grey })) as unknown;
    if (process.env.BREAK_MARKS_FIXTURE_WRITE === "1") writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`);
    expect(now).toEqual(JSON.parse(readFileSync(FIXTURE, "utf-8")));
  });
});
