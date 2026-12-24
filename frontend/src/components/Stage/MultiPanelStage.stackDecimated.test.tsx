// The Select rows box on a per-channel stack whose payload the server DECIMATED. `splitPayload` used to drop the
// payload's `rowIds` and `decimated`, so every such panel refused. Now each panel keeps them, a box selects the sheet
// rows of the points the panel DREW (traced through `rowIds`, each checked against its row), and the status line says
// how many rows the panel drew. Real pointer events on real uPlot panels; the expected rows are a plain filter over the
// sheet. The fetch is stubbed to answer as the server does: every third row, with its `rows` map.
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
// The server's answer for a long sheet: every third row (and its row map), flagged decimated. `corrupt` shifts a Y.
const answer = vi.hoisted(() => ({ corrupt: false, mapped: true }));
vi.mock("../../lib/plotdata", async (orig) => {
  const mod = await orig<typeof import("../../lib/plotdata")>();
  return {
    ...mod,
    fetchPlot: async (data: { time: number[]; values: number[][] }, _ly: boolean, _lx: boolean, channels: number[]) => {
      const kept = data.time.map((_t, i) => i).filter((i) => i % 3 === 0);
      return {
        data: [kept.map((i) => data.time[i]), ...channels.map((c) => kept.map((i) => data.values[i][c] + (answer.corrupt ? 1 : 0)))],
        series: channels.map((c) => ({ label: `c${c}`, unit: "", axis: 0 })),
        xLabel: "x", xUnit: "", decimated: true, ...(answer.mapped ? { rowIds: kept } : {}),
      };
    },
  };
});

import type uPlot from "uplot";
import type uPlotType from "uplot";

import { loadToolPlugins } from "../../lib/axisExtrasHook";
import type { Dataset } from "../../lib/types";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

const N = 60;
const X = Array.from({ length: N }, (_, i) => i);
const sheet = (): Dataset => ({
  id: "d", name: "d.csv",
  data: { time: X, values: X.map((x) => [x * 1.5, x * 2]), labels: ["y", "z"], units: ["", ""], metadata: {} },
});
const tick = () => new Promise((r) => setTimeout(r, 0));
const panels = () => created as uPlot[];

function lay(u: uPlot): uPlot {
  Object.defineProperty(u.over, "clientWidth", { value: u.bbox.width, configurable: true });
  Object.defineProperty(u.over, "clientHeight", { value: u.bbox.height, configurable: true });
  const box = { left: 0, top: 0, right: u.bbox.width, bottom: u.bbox.height, width: u.bbox.width, height: u.bbox.height, x: 0, y: 0 };
  u.over.getBoundingClientRect = () => ({ ...box, toJSON: () => box });
  return u;
}
function mouse(type: string, u: uPlot, x: number, y: number): void {
  const e = new MouseEvent(type, { button: 0, buttons: type === "mouseup" ? 0 : 1, clientX: x, clientY: y, bubbles: true });
  Object.defineProperty(e, "movementX", { value: 1 });
  (type === "mousemove" || type === "mousedown" ? u.over : document).dispatchEvent(e);
}
function boxIn(u: uPlot, b: { x: [number, number]; y: [number, number] }): void {
  const [x0, y0, x1, y1] = [u.valToPos(b.x[0], "x"), u.valToPos(b.y[1], "y"), u.valToPos(b.x[1], "x"), u.valToPos(b.y[0], "y")];
  mouse("mousedown", u, x0, y0);
  mouse("mousemove", u, (x0 + x1) / 2, (y0 + y1) / 2);
  mouse("mousemove", u, x1, y1);
  mouse("mouseup", u, x1, y1);
}
const selected = () => useApp.getState().selection?.rows;

async function mount() {
  useApp.setState({ datasets: [sheet()], activeId: "d", yKeys: [0, 1], xKey: null, stackMode: true, plotTool: "select" });
  render(<MultiPanelStage composition={null} />);
  await waitFor(() => expect(panels().length).toBe(2));
  await tick();
  return panels().map(lay);
}

beforeAll(() => loadToolPlugins());
beforeEach(() => {
  created.length = 0;
  answer.corrupt = false;
  answer.mapped = true;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
});
afterEach(() => {
  [...panels()].forEach((u) => u.destroy()); // a copy: destroy() takes the plot out of the list
  cleanup(); // unmount while the stubs still stand: a late lazy chunk re-renders what is mounted
  vi.unstubAllGlobals();
});

describe("a box on a server-decimated stack panel", () => {
  it("selects the sheet rows of the points the panel drew, and the status line says how many it drew", async () => {
    const ps = await mount();
    boxIn(ps[1], { x: [10, 40], y: [0, 1000] }); // panel 1 is z = 2x: the whole x band
    // Drawn rows are 0, 3, 6, ...; a plain filter over the sheet.
    const want = X.filter((r) => r % 3 === 0 && r >= 10 && r <= 40);
    await waitFor(() => expect(selected()).toEqual(want));
    expect(want.length).toBeGreaterThan(3);
    expect(useApp.getState().status).toContain(`selected ${want.length} rows in panel`);
    expect(useApp.getState().status).toContain(`draws ${N / 3} of its ${N} rows`);
  });

  it("selects by the panel's own channel inside a 2-D box", async () => {
    const ps = await mount();
    boxIn(ps[0], { x: [0, 59], y: [30, 60] }); // y = 1.5x in [30, 60]  =>  x in [20, 40]
    const want = X.filter((r) => r % 3 === 0 && r * 1.5 >= 30 && r * 1.5 <= 60);
    await waitFor(() => expect(selected()).toEqual(want));
  });

  it.each([
    ["a drawn point is not its row's value", { corrupt: true, mapped: true }],
    ["the payload names no rows", { corrupt: false, mapped: false }],
  ])("refuses with a reason when %s", async (_why, mode) => {
    Object.assign(answer, mode);
    const ps = await mount();
    boxIn(ps[1], { x: [10, 40], y: [0, 1000] });
    await waitFor(() => expect(useToasts.getState().toasts.map((t) => t.msg).join(" | ")).toContain("not the sheet's rows"));
    expect(selected() ?? []).toEqual([]);
  });
});
