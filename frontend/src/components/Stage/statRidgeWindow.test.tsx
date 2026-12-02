// The ridgeline's opt-in value window, density extension, fill opacity and outline, through the real
// stage hook and the real toolbar field, pinned to `tests/fixtures/wire/stat_ridgeline_window.json`
// (its Python half, `tests/test_stat_ridgeline_window.py`, draws the same request with matplotlib).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statsRidgeline } from "../../lib/api/statsDist2";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { RIDGE_FILL_ALPHA, RIDGE_OUTLINE_COLOR, ridgelineGeometry, type RidgelineGeometry, type RidgelineWire } from "../../lib/statRidgeline";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import StatDist2Controls from "./StatDist2Controls";
import { draw } from "./statRender";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const here = dirname(fileURLToPath(import.meta.url));
const FX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_ridgeline_window.json"), "utf-8")) as {
  request: { data: number[][]; ridgeline: Record<string, unknown> } & Record<string, unknown>;
  response: RidgelineWire;
  geometry: RidgelineGeometry;
  outline_color: string;
  outline_closed: boolean;
};
const EXTRA = { ridgeMin: -1, ridgeMax: 9, ridgeCut: 1, ridgeAlpha: 0.4, ridgeOutline: true };

const nan = Number.NaN;
const [GA, GB, GC] = FX.request.data;
const rows = Math.max(GA.length, GB.length, GC.length);
const RDATA: DataStruct = {
  time: Array.from({ length: rows }, (_, i) => i),
  values: Array.from({ length: rows }, (_, i) => [GA[i] ?? nan, GB[i] ?? nan, GC[i] ?? nan]),
  labels: ["A", "B", "C"],
  units: ["", "", ""],
  metadata: {},
};
const dataset: Dataset = { id: "r", name: "r.csv", data: RDATA };
const stripPalette = (r: unknown) => {
  const { palette: _p, ...rest } = r as Record<string, unknown>;
  return rest;
};

function useWiredStage() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(statsRidgeline).mockResolvedValue(FX.response);
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [dataset], activeId: "r", statMode: true, statPicks: { mode: "ridgeline", ridgeOverlap: 1.5 },
    plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [],
  });
});

async function stage(extra?: typeof EXTRA) {
  const hook = renderHook(() => useWiredStage());
  act(() => hook.result.current.setGroupCol(null));
  await waitFor(() => expect(hook.result.current.draw?.mode).toBe("ridgeline"));
  if (extra) {
    act(() => hook.result.current.setDist2Extra(extra));
    await waitFor(() => expect(hook.result.current.draw?.mode === "ridgeline" && hook.result.current.draw.outline).toBe(true));
  }
  return hook;
}

type Stroke = { pts: { x: number; y: number }[]; style: unknown; alpha: number; filled: boolean; closed: boolean };
function recorder() {
  const marks: Stroke[] = [];
  let cur: { x: number; y: number }[] = [];
  let closed = false;
  let alpha = 1;
  let style: unknown = "";
  const noop = () => {};
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "beginPath") return () => { cur = []; closed = false; };
      if (k === "closePath") return () => { closed = true; };
      if (k === "moveTo" || k === "lineTo") return (x: number, y: number) => cur.push({ x, y });
      if (k === "stroke") return () => marks.push({ pts: cur, style, alpha, filled: false, closed });
      if (k === "fill") return () => marks.push({ pts: cur, style, alpha, filled: true, closed });
      if (k === "globalAlpha") return alpha;
      return noop;
    },
    set(_t, k: string, v) {
      if (k === "globalAlpha") alpha = v as number;
      if (k === "strokeStyle") style = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, marks };
}
const canvas = (ctx: CanvasRenderingContext2D) => ({ getContext: () => ctx, width: 0, height: 0 }) as unknown as HTMLCanvasElement;
const host = { clientWidth: 600, clientHeight: 400 } as HTMLElement;
const RECT = { x: 60, y: 20, w: 520, h: 332 };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

describe("ridgeline look: the stage and the fixture agree", () => {
  it("asks for the extension, carries the window and look, and exports the fixture request", async () => {
    const { result } = await stage(EXTRA);
    await waitFor(() => expect(vi.mocked(statsRidgeline).mock.calls.at(-1)![2]).toBe(1));
    const d = result.current.draw;
    expect(d?.mode === "ridgeline" && [d.xMin, d.xMax, d.cut, d.alpha, d.outline]).toEqual([-1, 9, 1, 0.4, true]);
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
    expect(stripPalette(spec)).toEqual(stripPalette(FX.request));
  });

  it("with nothing set the request, the draw and the export are today's", async () => {
    const { result } = await stage();
    expect(vi.mocked(statsRidgeline).mock.calls.at(-1)![2]).toBeUndefined();
    const d = result.current.draw;
    expect(d?.mode === "ridgeline" && [d.xMin, d.xMax, d.cut, d.alpha, d.outline]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0] as { ridgeline: Record<string, unknown> };
    expect(Object.keys(spec.ridgeline).sort()).toEqual(["bw", "overlap"]);
  });

  it("a window with no width is refused with its reason and draws nothing", async () => {
    const { result } = await stage();
    act(() => result.current.setDist2Extra({ ridgeMin: 500 })); // past every curve (the data ends near 10)
    await waitFor(() => expect(result.current.error).toMatch(/no width/));
  });
});

describe("ridgeline look: the canvas draws the fixture", () => {
  it("the window, the opacity and an open black outline over each fill", async () => {
    const { result } = await stage(EXTRA);
    const { ctx, marks } = recorder();
    draw(canvas(ctx), host, result.current.draw);
    const g = FX.geometry;
    expect(ridgelineGeometry(FX.response, 1.5, false, undefined, -1, 9)).toEqual(g); // the TS builder agrees with Python's
    expect(RIDGE_OUTLINE_COLOR).toBe(FX.outline_color);
    expect(FX.outline_closed).toBe(false);
    const [x0, x1] = g.domain;
    const [y0, y1] = g.y_domain;
    const px = (x: number) => RECT.x + ((x - x0) / (x1 - x0)) * RECT.w;
    const py = (y: number) => RECT.y + RECT.h - ((y - y0) / (y1 - y0)) * RECT.h;
    g.ridges.forEach((r) => {
      const same = (m: Stroke) => m.pts.length === r.fill.length && m.pts.every((v, i) => near(v.x, px(r.fill[i][0])) && near(v.y, py(r.fill[i][1])));
      const fills = marks.filter((m) => m.filled && same(m));
      expect(fills).toHaveLength(1);
      expect(fills[0].alpha).toBe(0.4);
      const outlines = marks.filter((m) => !m.filled && m.style === FX.outline_color && same(m));
      expect(outlines).toHaveLength(1);
      expect(outlines[0].closed).toBe(false); // the open path base, curve, base: no black line along the baseline (wire fixture `outline_closed`)
      expect(fills[0].closed).toBe(true);
      expect(marks.indexOf(outlines[0])).toBeGreaterThan(marks.indexOf(fills[0]));
    });
  });

  it("by default: today's opacity and no outline", async () => {
    const { result } = await stage();
    const { ctx, marks } = recorder();
    draw(canvas(ctx), host, result.current.draw);
    expect(marks.filter((m) => m.filled).every((m) => m.alpha === RIDGE_FILL_ALPHA)).toBe(true);
    expect(marks.some((m) => m.style === RIDGE_OUTLINE_COLOR)).toBe(false);
  });
});

describe("ridgeline look: saved values are re-validated", () => {
  it("keeps well formed values and drops a window with no width, whole", () => {
    expect(cleanDist2Extra(EXTRA)).toEqual(EXTRA);
    expect(cleanDist2Extra({ ridgeMin: 5, ridgeMax: 5 })).toEqual({});
    expect(cleanDist2Extra({ ridgeMin: 9, ridgeMax: -1 })).toEqual({});
    expect(cleanDist2Extra({ ridgeMin: 5 })).toEqual({ ridgeMin: 5 });
    expect(cleanDist2Extra({ ridgeCut: -1, ridgeAlpha: 0, ridgeMin: "x", ridgeOutline: "yes" })).toEqual({});
    expect(cleanDist2Extra({ ridgeCut: 11, ridgeAlpha: 1.5 })).toEqual({});
    expect(cleanDist2Extra({ ridgeCut: 0, ridgeAlpha: 1 })).toEqual({ ridgeCut: 0, ridgeAlpha: 1 });
  });
});

function Toolbar() {
  const st = useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
  return <StatDist2Controls st={st} />;
}

describe("ridgeline look: the toolbar fields", () => {
  const type = (label: string, text: string) => {
    const f = screen.getByLabelText(label);
    fireEvent.focus(f);
    fireEvent.change(f, { target: { value: text } });
    fireEvent.keyDown(f, { key: "Enter" });
  };

  it("typing the limits, extension and opacity and ticking outline reaches the saved picks and the request", async () => {
    render(<Toolbar />);
    await waitFor(() => expect(vi.mocked(statsRidgeline).mock.calls.length).toBeGreaterThan(0));
    type("ridgeline minimum", "-1");
    type("ridgeline maximum", "9");
    type("ridgeline extension", "1");
    type("ridgeline opacity", "0.4");
    fireEvent.click(screen.getByLabelText("outline"));
    await waitFor(() => expect(useApp.getState().statPicks.dist2Extra).toEqual(EXTRA));
    await waitFor(() => expect(vi.mocked(statsRidgeline).mock.calls.at(-1)![2]).toBe(1));
  });

  it("a minimum at or above the maximum is refused beside the field and changes nothing", async () => {
    useApp.setState({ statPicks: { mode: "ridgeline", ridgeOverlap: 1.5, dist2Extra: { ridgeMax: 3 } } });
    render(<Toolbar />);
    await waitFor(() => expect(vi.mocked(statsRidgeline).mock.calls.length).toBeGreaterThan(0));
    type("ridgeline minimum", "3");
    expect((await screen.findByRole("alert")).textContent).toMatch(/minimum must be below the maximum/);
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ ridgeMax: 3 });
    type("ridgeline opacity", "0");
    await waitFor(() => expect(screen.getAllByRole("alert").some((a) => /opacity/.test(a.textContent ?? ""))).toBe(true));
    type("ridgeline extension", "11");
    await waitFor(() => expect(screen.getAllByRole("alert").some((a) => /bandwidths/.test(a.textContent ?? ""))).toBe(true));
  });
});
