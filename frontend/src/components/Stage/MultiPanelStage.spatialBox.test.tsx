// Plan item 31: the Select rows box on the panels of a page drawn from their own sheets. Real pointer events on the real
// stage and real uPlots; the rows compared with numpy's (`tests/fixtures/wire/box_select_spatial.json`, kept honest by
// `tests/test_box_select_spatial_fixture.py`): each panel selects rows of ITS OWN sheet, its window applied and its
// excluded rows left out. A hand-edited window that no longer fits the sheet is not applied (every row selectable).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { created } = vi.hoisted(() => {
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
  return { created: [] as unknown[] };
});
vi.mock("uplot", async (orig) => {
  const mod = await orig<{ default: typeof uPlotType }>();
  const Real = mod.default;
  class Spy extends Real {
    constructor(...a: ConstructorParameters<typeof uPlotType>) {
      super(...a);
      created.push(this);
    }
  }
  return { ...mod, default: Spy };
});

import type uPlot from "uplot";
import type uPlotType from "uplot";

import { loadToolPlugins } from "../../lib/axisExtrasHook";
import { spatialComposition } from "../../lib/composition";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useToasts } from "../../store/toasts";
import MultiPanelStage from "./MultiPanelStage";

interface Box { x: [number, number]; y: [number, number] }
interface Side { x: number[]; y: number[]; box: { x: [number, number]; y: [number, number] }; rows: number[] }
interface Fixture { a: Side; b: Side & { excluded: number[]; window: { from: number; to: number }; unwindowed_rows: number[] } }
const F = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "tests", "fixtures", "wire", "box_select_spatial.json"), "utf-8")) as Fixture;

const sheet = (id: string, x: number[], y: number[], excluded?: number[]): Dataset => ({
  id, name: `${id}.csv`, ...(excluded ? { excludedRows: excluded } : {}),
  data: { time: x, values: y.map((v) => [v]), labels: ["y"], units: [""], metadata: {} },
});
const panel = (datasetId: string, col: number, fig: string) => ({
  datasetId, xKey: null, yKeys: [0], xLim: [0, 40] as [number, number], yLim: [0, 100] as [number, number], xLog: false, yLog: false, row: 0, col, sourceFigureIds: [fig],
});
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

const selection = () => useApp.getState().selection;

async function mount(mode: "hide" | "grey", extra: Record<string, unknown> = {}) {
  const composition = spatialComposition([panel("d1", 0, "G/a"), panel("d2", 1, "G/b")]);
  useApp.setState({
    datasets: [sheet("d1", F.a.x, F.a.y), sheet("d2", F.b.x, F.b.y, F.b.excluded)], activeId: "d1", xKey: null, yKeys: [0], stackMode: true,
    composition, excludedDisplay: mode, plotTool: "select", ...extra,
  });
  render(<MultiPanelStage composition={composition} />);
  await waitFor(() => expect(panels().filter((u) => u.root.isConnected).length).toBe(2));
  await tick();
  return panels().filter((u) => u.root.isConnected).map(lay);
}

beforeAll(() => loadToolPlugins());
beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
});
afterEach(() => {
  panels().forEach((u) => u.destroy());
  cleanup(); // unmount while the stubs still stand: a late lazy chunk re-renders what is mounted
  vi.unstubAllGlobals();
});

describe("a page of panels drawn from their own sheets", () => {
  describe.each(["hide", "grey"] as const)("with excluded rows %s", (mode) => {
    it("a box in the active sheet's panel selects its rows, as numpy finds them", async () => {
      const ps = await mount(mode);
      const [a, b] = corners(ps[0], F.a.box);
      drag(ps[0], a, b);
      await waitFor(() => expect(selection()?.rows).toEqual(F.a.rows));
      expect(selection()?.datasetId).toBe("d1");
      expect(useApp.getState().status).toBe(`selected ${F.a.rows.length} rows in panel 1`);
      expect([ps[1].select.width, ps[1].select.height]).toEqual([0, 0]); // the box belongs to its own panel: nothing mirrored across the page
    });

    it("a box in another sheet's panel selects rows of THAT sheet: its window applied, its excluded row left out", async () => {
      const ps = await mount(mode, { panelRowRanges: { "fig:G/b@d2": F.b.window } });
      const [a, b] = corners(ps[1], F.b.box);
      drag(ps[1], a, b);
      await waitFor(() => expect(selection()?.rows).toEqual(F.b.rows));
      expect(selection()?.datasetId).toBe("d2");
      expect(useApp.getState().status).toContain("of “d2.csv” (make it the active sheet to Keep or Exclude them) in panel 2");
      expect(F.b.rows).not.toContain(14);
      expect(F.b.rows).not.toEqual(F.b.unwindowed_rows);
    });

    it("without a window the same box selects every non-excluded row of the sheet in it", async () => {
      const ps = await mount(mode);
      const [a, b] = corners(ps[1], F.b.box);
      drag(ps[1], a, b);
      await waitFor(() => expect(selection()?.rows).toEqual(F.b.unwindowed_rows));
    });
  });

  it("a box spanning the panel's whole height selects only drawn, non-excluded rows inside its window", async () => {
    const ps = await mount("hide", { panelRowRanges: { "fig:G/b@d2": F.b.window } });
    const u = ps[1];
    drag(u, [u.valToPos(12.5, "x"), 2], [u.valToPos(16.5, "x"), u.bbox.height - 2]);
    await waitFor(() => expect(selection()?.datasetId).toBe("d2"));
    expect(selection()!.rows.every((r) => r >= 10 && r <= 29 && r !== 14)).toBe(true);
  });

  it("a window that no longer fits its sheet is not applied: rows are the sheet's own, unshifted", async () => {
    const ps = await mount("hide", { panelRowRanges: { "fig:G/b@d2": { from: 10, to: 999 } } });
    const [a, b] = corners(ps[1], F.b.box);
    drag(ps[1], a, b);
    await waitFor(() => expect(selection()?.rows).toEqual(F.b.unwindowed_rows));
  });
});
