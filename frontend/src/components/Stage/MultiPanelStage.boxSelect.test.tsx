// Plan item 22: the Select rows box on the panels of a multi-panel layout. Real pointer events on real uPlot panels
// (a facet grid, an x-break row), the rows compared with numpy's selection of the points inside the box in the
// panel's own data coordinates, with the sheet's excluded rows removed and a row window's offset applied
// (`tests/fixtures/wire/box_select_panels.json`, kept honest by `tests/test_box_select_panels_fixture.py`).
// A per-channel stack names the sheet rows from each panel's own payload (verified); a grid that greys excluded rows
// is selected through its non-excluded points; one split by a group names its rows through each panel's own `rowIds`, verified.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { created, plots } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  class NoopPath extends (globalThis as unknown as { Path2D: new () => object }).Path2D {
    moveTo() {}
    lineTo() {}
    addPath() {}
    rect() {}
    arc() {}
    closePath() {}
    bezierCurveTo() {}
  }
  (globalThis as { Path2D?: unknown }).Path2D = NoopPath;
  const mq = { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
  window.matchMedia ??= (() => mq) as unknown as typeof window.matchMedia;
  const plots = livePlots<unknown>();
  return { plots, created: plots.live };
});
vi.mock("uplot", async (orig) => {
  const mod = await orig<{ default: typeof uPlotType }>();
  const Real = mod.default;
  class Spy extends Real {
    constructor(...a: ConstructorParameters<typeof uPlotType>) {
      super(...a);
      plots.add(this, this);
      const destroy = this.destroy; // uPlot sets its methods on the instance, so wrap it there
      this.destroy = () => {
        plots.drop(this);
        destroy.call(this);
      };
    }
  }
  return { ...mod, default: Spy };
});

import type uPlot from "uplot";
import type uPlotType from "uplot";

import { loadToolPlugins } from "../../lib/axisExtrasHook";
import { breakCompositionFromData, facetCompositionFromBinding } from "../../lib/facet";
import { windowedDataset } from "../../lib/rowWindowDataset";
import { analysisData } from "../../lib/rowstate";
import { STACK_UNTRACEABLE, stackBoxRows } from "../../lib/stackBoxRows";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useToasts } from "../../store/toasts";
import { selectedBlock } from "../workshops/namedranges/nameBoxModel";
import MultiPanelStage from "./MultiPanelStage";

interface Box { x: [number, number]; y: [number, number] }
interface Fixture {
  facet: { x: number[]; y: number[]; g: number[]; excluded: number[]; level: number; box: Box; rows: number[];
    cross: { level: number; x0: number; y: [number, number]; rows: number[] }; window: { from: number; to: number; rows: number[] } };
  break: { x: number[]; y: number[]; breaks: [number, number][]; panel: number; box: Box; rows: number[] };
}
const F = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "tests", "fixtures", "wire", "box_select_panels.json"), "utf-8")) as Fixture;

const sheet = (x: number[], y: number[], g?: number[], excluded?: number[]): Dataset => ({
  id: "d", name: "d.csv", ...(excluded ? { excludedRows: excluded } : {}),
  data: { time: x, values: y.map((v, i) => (g ? [v, g[i]] : [v])), labels: g ? ["y", "g"] : ["y"], units: g ? ["", ""] : [""], metadata: {} },
});
const facetSheet = () => sheet(F.facet.x, F.facet.y, F.facet.g, F.facet.excluded);
/** The same sheet with a third column `h` (row parity) to Group by: two encoded series per panel, one per level of `h`. */
const groupedSheet = (): Dataset => {
  const d = facetSheet();
  return { ...d, data: { ...d.data, values: d.data.values.map((v, r) => [...v, r % 2]), labels: [...d.data.labels, "h"], units: [...d.data.units, ""] } };
};

const tick = () => new Promise((r) => setTimeout(r, 0));
const panels = () => created as uPlot[];

/** Give a panel jsdom's missing layout: its own plot-area size. */
function lay(u: uPlot): uPlot {
  Object.defineProperty(u.over, "clientWidth", { value: u.bbox.width, configurable: true });
  Object.defineProperty(u.over, "clientHeight", { value: u.bbox.height, configurable: true });
  const box = { left: 0, top: 0, right: u.bbox.width, bottom: u.bbox.height, width: u.bbox.width, height: u.bbox.height, x: 0, y: 0 };
  u.over.getBoundingClientRect = () => ({ ...box, toJSON: () => box });
  return u;
}
function mouse(u: uPlot, type: string, x: number, y: number): void {
  const e = new MouseEvent(type, { button: 0, buttons: type === "mouseup" ? 0 : 1, clientX: x, clientY: y, bubbles: true });
  Object.defineProperty(e, "movementX", { value: 1 }); // uPlot drops a mousemove during a drag that moved 0 px
  (type === "mousemove" || type === "mousedown" ? u.over : document).dispatchEvent(e);
}
/** Drag in panel `u` from (x0, y0) to (x1, y1) in plot-area px, with a mid-way move. */
function drag(u: uPlot, [x0, y0]: [number, number], [x1, y1]: [number, number]): void {
  mouse(u, "mousedown", x0, y0);
  mouse(u, "mousemove", (x0 + x1) / 2, (y0 + y1) / 2);
  mouse(u, "mousemove", x1, y1);
  mouse(u, "mouseup", x1, y1);
}
/** The box in panel `u`'s own data coordinates, as a drag's two corners. */
const corners = (u: uPlot, b: Box): [[number, number], [number, number]] => [
  [u.valToPos(b.x[0], "x"), u.valToPos(b.y[1], "y")],
  [u.valToPos(b.x[1], "x"), u.valToPos(b.y[0], "y")],
];
const selected = () => useApp.getState().selection?.rows;
const toasts = () => useToasts.getState().toasts.map((t) => t.msg).join(" | ");

async function mountFacet(ds: Dataset, extra: Record<string, unknown> = {}) {
  const rowRange = (extra.rowRange ?? undefined) as { from: number; to: number } | undefined;
  useApp.setState({ datasets: [ds], activeId: "d", facetKey: 1, yKeys: [0], xKey: null, stackMode: true, plotTool: "select", ...extra });
  const composition = facetCompositionFromBinding(windowedDataset(ds, rowRange), 1, null, [0]);
  render(<MultiPanelStage composition={composition} />);
  // A split grid rebuilds its panels once the encoding module has loaded: take the live ones.
  const live = () => panels().filter((u) => u.root.isConnected);
  await waitFor(() => expect(live().length).toBe(3));
  if (extra.groupKey != null) await waitFor(() => expect(live().map((u) => u.series.length >= 3)).toEqual([true, true, true])); // the encoding module has loaded
  await tick();
  return live().map(lay);
}

beforeAll(() => loadToolPlugins());
beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
});
afterEach(() => {
  [...panels()].forEach((u) => u.destroy()); // a copy: destroy() takes the plot out of the list
  cleanup(); // unmount while the stubs still stand: a late lazy chunk re-renders what is mounted
  vi.unstubAllGlobals();
});

describe("a facet grid", () => {
  // "hide" prunes the excluded row from the panels (rows after it move up one), "grey" draws it as a muted point.
  describe.each(["hide", "grey"] as const)("with excluded rows %s", (mode) => {
  it("a box in one panel selects that panel's rows, as numpy finds them", async () => {
    const ps = await mountFacet(facetSheet(), { excludedDisplay: mode });
    const [a, b] = corners(ps[F.facet.level], F.facet.box);
    drag(ps[F.facet.level], a, b);
    await waitFor(() => expect(selected()).toEqual(F.facet.rows));
    expect(F.facet.rows.length).toBeGreaterThanOrEqual(3);
    expect(useApp.getState().status).toContain("selected 3 rows in panel");
    // No other panel mirrors the drag.
    ps.filter((_u, i) => i !== F.facet.level).forEach((u) => expect([u.select.width, u.select.height]).toEqual([0, 0]));
  });

  it("the same box drawn in a neighbouring panel selects that panel's own rows, never the first panel's", async () => {
    const ps = await mountFacet(facetSheet(), { excludedDisplay: "hide" });
    const [a, b] = corners(ps[2], F.facet.box);
    drag(ps[2], a, b);
    await waitFor(() => expect(selected()?.length).toBeGreaterThan(0));
    expect(selected()!.every((r) => F.facet.g[r] === 2 && F.facet.x[r] >= 7.5 && F.facet.x[r] <= 25.5 && F.facet.y[r] >= 20 && F.facet.y[r] <= 63)).toBe(true);
    const want = F.facet.x.flatMap((x, r) => (F.facet.g[r] === 2 && x >= 7.5 && x <= 25.5 && F.facet.y[r] >= 20 && F.facet.y[r] <= 63 ? [r] : []));
    expect(selected()).toEqual(want);
  });

  it("a drag that leaves its panel is clipped to the panel where it started", async () => {
    const { level, x0, y, rows } = F.facet.cross;
    const ps = await mountFacet(facetSheet(), { excludedDisplay: "hide" });
    const u = ps[level];
    drag(u, [u.valToPos(x0, "x"), u.valToPos(y[1], "y")], [u.bbox.width + 4000, u.valToPos(y[0], "y")]);
    await waitFor(() => expect(selected()).toEqual(rows));
    expect(selected()!.every((r) => F.facet.g[r] === level)).toBe(true); // no neighbour's rows came with it
  });

  it("a drag that exits its panel keeps following the pointer, clamped to the panel edge", async () => {
    const { level, x0, y } = F.facet.cross;
    const ps = await mountFacet(facetSheet(), { excludedDisplay: "hide" });
    const u = ps[level];
    // What a browser sends: moves over the panel, then mouseleave at the edge, then moves over the page
    // (never over the panel) with the button still down, then the button released out there.
    const start: [number, number] = [u.valToPos(x0, "x"), u.valToPos(y[1], "y")];
    mouse(u, "mousedown", ...start);
    mouse(u, "mousemove", u.bbox.width - 20, u.bbox.height / 2);
    u.over.dispatchEvent(new MouseEvent("mouseleave", { clientX: u.bbox.width + 1, clientY: u.bbox.height / 2 }));
    for (const [px, py] of [[u.bbox.width + 80, u.bbox.height + 40], [u.bbox.width + 400, u.bbox.height + 300]]) {
      document.body.dispatchEvent(new MouseEvent("mousemove", { buttons: 1, clientX: px, clientY: py, bubbles: true }));
    }
    mouse(u, "mouseup", u.bbox.width + 400, u.bbox.height + 300);
    // numpy's answer: the rows of this level inside x0..panel right edge and panel bottom edge..y[1] (excluded rows hidden).
    const [xr, yb] = [u.posToVal(u.bbox.width, "x"), u.posToVal(u.bbox.height, "y")];
    const want = F.facet.x.flatMap((x, r) => (
      F.facet.g[r] === level && !F.facet.excluded.includes(r) && x >= x0 && x <= xr && F.facet.y[r] >= yb && F.facet.y[r] <= y[1] ? [r] : []
    ));
    expect(want.length).toBeGreaterThan(F.facet.cross.rows.length - 1);
    await waitFor(() => expect(selected()).toEqual(want));
  });

  it("honours the plot's row window: the rows are the sheet's, offset by the window's first row", async () => {
    const win = { from: F.facet.window.from, to: F.facet.window.to };
    const ps = await mountFacet(facetSheet(), { rowRange: win, excludedDisplay: mode });
    const [a, b] = corners(ps[F.facet.level], F.facet.box);
    drag(ps[F.facet.level], a, b);
    await waitFor(() => expect(selected()).toEqual(F.facet.window.rows));
  });
  });

  describe("split by a group (one encoded series per level, panels named by `rowIds`)", () => {
    it("a box in one panel selects the same rows as the unsplit grid, as numpy finds them", async () => {
      const ps = await mountFacet(groupedSheet(), { groupKey: 2, excludedDisplay: "hide" });
      const [a, b] = corners(ps[F.facet.level], F.facet.box);
      drag(ps[F.facet.level], a, b);
      await waitFor(() => expect(selected()).toEqual(F.facet.rows));
      expect(useApp.getState().status).toContain("selected 3 rows in panel");
      expect(toasts()).toBe("");
      expect(ps[F.facet.level].series.length).toBe(3); // x and one series per level of `h`: the grid is really split
    });

    // Pass 20 U4: "the selection has gaps" is NOT a toast of the box. It is the worksheet Name box's hint for ANY selection that
    // is not one block of rows (ROW_RANGE_CONTRACT 5.5, refused when naming it). The box raises no toast (above), and the Name
    // box reads the SAME sheet rows the box selected: it warns exactly when those rows have a gap in the sheet, and not when
    // they are one block. A grid split by a group over an interleaved sheet really selects gapped rows.
    it("leaves the Name box to say 'gaps' only when the selected sheet rows really have a gap", async () => {
      const ps = await mountFacet(groupedSheet(), { groupKey: 2, excludedDisplay: "hide" });
      const [a, b] = corners(ps[F.facet.level], F.facet.box);
      drag(ps[F.facet.level], a, b);
      await waitFor(() => expect(selected()).toEqual(F.facet.rows));
      const hint = (rows: readonly number[]) => selectedBlock({ cell: null, rows: new Set(rows), cols: new Set(), width: 2 });
      const rows = selected() ?? [];
      const gapped = rows.some((r, i) => i > 0 && r !== rows[i - 1] + 1); // numpy's rows, by hand
      expect("reason" in (hint(rows) ?? {})).toBe(gapped);
      expect(hint([4, 5, 6])).toEqual({ cols: [0, 1], rows: { from: 4, to: 6 } }); // one block: no warning
      expect(hint([2, 3, 6])).toEqual({ reason: "the selection has gaps (rows 3-4, 7): use Extract rows, or Exclude others" });
      expect(toasts()).toBe("");
    });

    it("a neighbouring panel selects its own rows, and the plot's row window offsets them", async () => {
      const win = { from: F.facet.window.from, to: F.facet.window.to };
      const ps = await mountFacet(groupedSheet(), { groupKey: 2, excludedDisplay: "hide", rowRange: win });
      const [a, b] = corners(ps[F.facet.level], F.facet.box);
      drag(ps[F.facet.level], a, b);
      await waitFor(() => expect(selected()).toEqual(F.facet.window.rows));
    });

    it("a panel that greys an excluded row selects the drawn, non-excluded rows, as the flat grid does", async () => {
      const level = F.facet.g[F.facet.excluded[0]]; // the panel that holds the excluded row
      expect(level).toBe(F.facet.level);
      const ps = await mountFacet(groupedSheet(), { groupKey: 2, excludedDisplay: "grey" });
      const [a, b] = corners(ps[level], F.facet.box);
      drag(ps[level], a, b);
      await waitFor(() => expect(selected()).toEqual(F.facet.rows)); // numpy's rows: the excluded row 13 is in the box's panel but not selected
      expect(F.facet.rows).not.toContain(F.facet.excluded[0]);
      expect(toasts()).not.toContain("couldn't select those points");
    });

    it("the same greyed panel with the plot's row window offsets its rows", async () => {
      const win = { from: F.facet.window.from, to: F.facet.window.to };
      const ps = await mountFacet(groupedSheet(), { groupKey: 2, excludedDisplay: "grey", rowRange: win });
      const [a, b] = corners(ps[F.facet.level], F.facet.box);
      drag(ps[F.facet.level], a, b);
      await waitFor(() => expect(selected()).toEqual(F.facet.window.rows));
    });
  });
});

describe("an x-break row", () => {
  it("a box in a segment selects that segment's rows, as numpy finds them", async () => {
    const { x, y, breaks, panel, box, rows } = F.break;
    const ds = sheet(x, y);
    useApp.setState({ datasets: [ds], activeId: "d", yKeys: [0], xKey: null, plotTool: "select" });
    const composition = breakCompositionFromData(analysisData(ds), breaks, null, [0]);
    render(<MultiPanelStage composition={composition} />);
    await waitFor(() => expect(panels().length).toBe(2));
    await tick();
    const ps = panels().map(lay);
    const [a, b] = corners(ps[panel], box);
    drag(ps[panel], a, b);
    await waitFor(() => expect(selected()).toEqual(rows));
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(useApp.getState().status).toContain(`in panel segment ${panel + 1}`);
  });
});

describe("a per-channel stack", () => {
  // Panel 0 draws y (the fixture's y), panel 1 draws z = 2x: each panel's box names the SHEET rows whose own
  // channel value lies in it, found here by a plain filter over the sheet (not through the panel payload).
  const stackSheet = (excluded?: number[]) => {
    const ds = sheet(F.facet.x, F.facet.y, undefined, excluded);
    ds.data.values = ds.data.values.map((r, i) => [r[0], F.facet.x[i] * 2]);
    ds.data.labels = ["y", "z"];
    ds.data.units = ["", ""];
    return ds;
  };
  const inBox = (x: number, v: number, b: { x: [number, number]; y: [number, number] }) => x >= b.x[0] && x <= b.x[1] && v >= b.y[0] && v <= b.y[1];
  async function mountStack(ds: Dataset, extra: Record<string, unknown> = {}) {
    useApp.setState({ datasets: [ds], activeId: "d", yKeys: [0, 1], xKey: null, stackMode: true, plotTool: "select", ...extra });
    render(<MultiPanelStage composition={null} />);
    await waitFor(() => expect(panels().length).toBe(2));
    await tick();
    return panels().map(lay);
  }
  const boxIn = (u: uPlot, b: { x: [number, number]; y: [number, number] }) => drag(u, ...corners(u, b));

  it("a box in each panel selects the rows whose own channel lies inside it", async () => {
    const ps = await mountStack(stackSheet());
    const b0 = { x: [5, 20], y: [10, 60] } as const;
    boxIn(ps[0], { x: [...b0.x], y: [...b0.y] });
    const want0 = F.facet.x.flatMap((x, r) => (inBox(x, F.facet.y[r], { x: [...b0.x], y: [...b0.y] }) ? [r] : []));
    await waitFor(() => expect(selected()).toEqual(want0));
    expect(want0.length).toBeGreaterThanOrEqual(3);
    const b1 = { x: [8, 30] as [number, number], y: [20, 50] as [number, number] };
    boxIn(ps[1], b1);
    const want1 = F.facet.x.flatMap((x, r) => (inBox(x, x * 2, b1) ? [r] : []));
    await waitFor(() => expect(selected()).toEqual(want1));
    expect(want1).not.toEqual(want0); // the second panel selects by ITS channel, not the first's
    expect(useApp.getState().status).toContain("selected");
  });

  it("an excluded row is never selected, and the rows after it keep their SHEET numbers", async () => {
    const b = { x: [5, 20] as [number, number], y: [10, 60] as [number, number] };
    const all = F.facet.x.flatMap((x, r) => (inBox(x, F.facet.y[r], b) ? [r] : []));
    const gone = all[1];
    const ps = await mountStack(stackSheet([gone]), { excludedDisplay: "hide" });
    boxIn(ps[0], b);
    await waitFor(() => expect(selected()).toEqual(all.filter((r) => r !== gone)));
  });

  it("honours the plot's row window: the rows are the sheet's, not positions in the window", async () => {
    const win = { from: F.facet.window.from, to: F.facet.window.to };
    const b = { x: [0, 100] as [number, number], y: [-1000, 1000] as [number, number] }; // the whole panel
    const ps = await mountStack(stackSheet(), { rowRange: win });
    boxIn(ps[0], b);
    const want = Array.from({ length: win.to - win.from + 1 }, (_, i) => win.from + i);
    await waitFor(() => expect(selected()).toEqual(want));
  });

  it("refuses with its reason when the panel's points are not the sheet's rows one-to-one", () => {
    const ds = stackSheet();
    const panel = { data: [F.facet.x.slice(0, 10), F.facet.y.slice(0, 10)], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" } as never;
    expect(stackBoxRows(panel, ds, null, null, { x0: 0, x1: 100, y: [-1000, 1000] })).toBe(STACK_UNTRACEABLE);
    const shifted = { ...(panel as object), data: [F.facet.x, F.facet.y.map((v) => v + 1)] } as never; // right length, wrong values
    expect(stackBoxRows(shifted, ds, null, null, { x0: 0, x1: 100, y: [-1000, 1000] })).toBe(STACK_UNTRACEABLE);
  });
});
