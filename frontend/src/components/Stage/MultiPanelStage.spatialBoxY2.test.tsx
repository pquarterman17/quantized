// #1298: the Select rows box on a spatial panel that draws a y2 overlay. A box carries its edges on BOTH value axes, and a
// row is selected when the point of ANY shown series is inside the box on THAT series' own axis. Real pointer events on the
// real stage and real uPlots; the rows compared with pandas' (`tests/fixtures/wire/box_select_y2.json`, kept honest by
// `tests/test_box_select_y2_fixture.py`), and shown to differ from what the primary axis alone would take.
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
import MultiPanelStage from "./MultiPanelStage";

interface Fixture {
  x: number[]; primary: number[]; secondary: number[];
  box: { x: [number, number]; y: [number, number]; y2: [number, number] };
  rows: number[]; primary_only_rows: number[]; secondary_only_rows: number[];
}
const F = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "tests", "fixtures", "wire", "box_select_y2.json"), "utf-8")) as Fixture;

const sheet: Dataset = {
  id: "d1", name: "d1.csv",
  data: { time: F.x, values: F.x.map((_v, i) => [F.primary[i], F.secondary[i]]), labels: ["p", "s"], units: ["", ""], metadata: {} },
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const panels = () => created as uPlot[];

function lay(u: uPlot): uPlot {
  Object.defineProperty(u.over, "clientWidth", { value: u.bbox.width, configurable: true });
  Object.defineProperty(u.over, "clientHeight", { value: u.bbox.height, configurable: true });
  const box = { left: 0, top: 0, right: u.bbox.width, bottom: u.bbox.height, width: u.bbox.width, height: u.bbox.height, x: 0, y: 0 };
  u.over.getBoundingClientRect = () => ({ ...box, toJSON: () => box });
  return u;
}
function mouse(u: uPlot, type: string, x: number, y: number): void {
  const e = new MouseEvent(type, { button: 0, buttons: type === "mouseup" ? 0 : 1, clientX: x, clientY: y, bubbles: true });
  Object.defineProperty(e, "movementX", { value: 1 });
  (type === "mousemove" || type === "mousedown" ? u.over : document).dispatchEvent(e);
}
function drag(u: uPlot, [x0, y0]: [number, number], [x1, y1]: [number, number]): void {
  mouse(u, "mousedown", x0, y0);
  mouse(u, "mousemove", (x0 + x1) / 2, (y0 + y1) / 2);
  mouse(u, "mousemove", x1, y1);
  mouse(u, "mouseup", x1, y1);
}

const panel = (y2Keys: number[] | null) => ({
  datasetId: "d1", xKey: null, yKeys: [0, 1], xLim: [0, 40] as [number, number], yLim: [0, 100] as [number, number], xLog: false, yLog: false,
  row: 0, col: 0, sourceFigureIds: ["G/a"], ...(y2Keys ? { y2Keys, y2Lim: [0, 1000] as [number, number] } : {}),
});

async function mount(y2Keys: number[] | null): Promise<uPlot> {
  const composition = spatialComposition([panel(y2Keys)]);
  useApp.setState({ datasets: [sheet], activeId: "d1", xKey: null, yKeys: [0, 1], stackMode: true, composition, plotTool: "select" });
  render(<MultiPanelStage composition={composition} />);
  await waitFor(() => expect(panels().filter((u) => u.root.isConnected).length).toBe(1));
  await tick();
  return lay(panels().filter((u) => u.root.isConnected)[0]);
}

beforeAll(() => loadToolPlugins());
beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
});
afterEach(() => {
  panels().forEach((u) => u.destroy());
  cleanup(); // unmount while the stubs still stand: a late lazy chunk re-renders what is mounted
  vi.unstubAllGlobals();
});

/** The box as a drag's two corners, drawn on the primary axis (the y2 edges follow from the shared plot height). */
const corners = (u: uPlot): [[number, number], [number, number]] => [
  [u.valToPos(F.box.x[0], "x"), u.valToPos(F.box.y[1], "y")],
  [u.valToPos(F.box.x[1], "x"), u.valToPos(F.box.y[0], "y")],
];

describe("a spatial panel with a y2 overlay", () => {
  it("a box selects through the y2 series by its own scale: the rows pandas finds, more than the primary axis alone", async () => {
    const u = await mount([1]);
    expect(u.posToVal(u.valToPos(F.box.y[1], "y"), "y2")).toBeCloseTo(F.box.y2[1], 0); // both axes read the same drawn box
    const [a, b] = corners(u);
    drag(u, a, b);
    await waitFor(() => expect(useApp.getState().selection?.rows).toEqual(F.rows));
    expect(useApp.getState().selection?.datasetId).toBe("d1");
    expect(F.rows.length).toBeGreaterThan(F.primary_only_rows.length);
  });

  it("without a y2 overlay the second channel stays on the primary axis, so the same box takes different rows", async () => {
    const u = await mount(null);
    const [a, b] = corners(u);
    drag(u, a, b);
    await waitFor(() => expect(useApp.getState().selection?.rows?.length).toBeGreaterThan(0));
    expect(useApp.getState().selection?.rows).not.toEqual(F.rows); // the secondary values (25..985) are read against the 0..100 box
  });
});
