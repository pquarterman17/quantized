// Stat Stage Q-Q options (orientation, reference line, confidence band), screen <-> export parity,
// pinned to the shared wire fixture `tests/fixtures/wire/stat_qq.json` (Python half:
// `tests/test_stat_qq.py`). The real hook is driven on the fixture's sample (plus one EXCLUDED row);
// the request it sends the route and the export it posts must be the fixture's, the TS vertices
// must equal the Python ones, and the canvas painter must draw them.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { cleanQQOpts, qqGeometry, type QQGeometry, type QQOpts } from "../../lib/statQQOpts";
import type { Dataset } from "../../lib/types";
import { parseWorkspace } from "../../lib/workspace";
import { serializeWorkspace } from "../../lib/workspaceSerialize";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { draw, plotRect } from "./statRender";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const here = dirname(fileURLToPath(import.meta.url));
interface Case {
  stats_request: { data: number[]; dist: string; line?: string; band?: string; level?: number };
  export_request: Record<string, unknown> & { dist3: { orientation: string; line: string; band?: string; level?: number } };
  response: Record<string, unknown> & { theoretical_quantiles: number[]; sample_quantiles: number[]; slope: number; intercept: number; band?: { lower: number[]; upper: number[] } };
  geometry: QQGeometry;
}
const FIXTURE = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_qq.json"), "utf-8")) as { data: number[]; cases: Record<string, Case> };
const FIX = FIXTURE.cases;

function closeTo(a: unknown, b: unknown): void {
  if (Array.isArray(b)) {
    expect((a as unknown[]).length).toBe(b.length);
    b.forEach((x, i) => closeTo((a as unknown[])[i], x));
  } else if (b && typeof b === "object") {
    expect(Object.keys(a as object).sort()).toEqual(Object.keys(b).sort());
    for (const k of Object.keys(b)) closeTo((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]);
  } else if (typeof b === "number") expect(a as number).toBeCloseTo(b, 9);
  else expect(a).toEqual(b);
}

/** The saved options that make the fixture's export request (the inverse of `qqExportFields`). */
function optsOf(c: Case): QQOpts {
  const o = c.export_request.dist3;
  return {
    ...(o.orientation === "data" ? { orientation: "data" as const } : {}),
    ...(o.line !== "ls" ? { line: o.line as "quartile" | "moment" } : {}),
    ...(o.band ? { band: { method: o.band as "order" | "wald", level: o.level! } } : {}),
  };
}

const requests: { path: string; body: Record<string, unknown> }[] = [];
let respond: (body: Record<string, unknown>) => unknown = () => ({});

function load(dist: string) {
  const ds: Dataset = {
    id: "q", name: "q.csv", excludedRows: [FIXTURE.data.length],
    data: {
      time: [...FIXTURE.data.map((_, i) => i), FIXTURE.data.length],
      values: [...FIXTURE.data.map((v) => [v]), [999]],
      labels: ["v"], units: [""], metadata: {},
    },
  };
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [ds], activeId: "q", statMode: true, statPicks: { mode: "qq", dist }, plotWindows: init.plotWindows,
    focusedWindowId: init.focusedWindowId, history: [], future: [],
  });
}
function useWiredStage() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}
async function qqStage(name: string, withOpts = true) {
  const c = FIX[name];
  load(c.stats_request.dist);
  const hook = renderHook(() => useWiredStage());
  if (withOpts) {
    const opts = optsOf(c);
    if (Object.keys(opts).length) act(() => hook.result.current.setDist2Extra({ qq: opts }));
  }
  await waitFor(() => {
    const d = hook.result.current.draw;
    expect(d?.mode === "qq" && !!d.band === !!c.response.band && d.slope === c.response.slope).toBe(true);
  });
  return hook;
}
const exported = async (hook: { result: { current: { exportFigure: (f: string) => Promise<unknown> } } }) => {
  await act(async () => {
    await hook.result.current.exportFigure("svg");
  });
  return vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
};
const noPalette = (r: unknown) => {
  const { palette: _p, ...rest } = r as Record<string, unknown>;
  return rest;
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  requests.length = 0;
  respond = (body) => {
    const hit = Object.values(FIX).find((c) => JSON.stringify(c.stats_request) === JSON.stringify(body));
    return hit ? hit.response : { detail: "unexpected request" };
  };
  vi.stubGlobal("fetch", vi.fn(async (path: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as Record<string, unknown>;
    requests.push({ path, body });
    const out = respond(body);
    return new Response(JSON.stringify(out), { status: "detail" in (out as object) ? 422 : 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("q-q: the TS vertices equal the Python ones", () => {
  it.each(Object.keys(FIX))("%s", (name) => {
    const c = FIX[name];
    const r = c.response;
    closeTo(
      qqGeometry({ theo: r.theoretical_quantiles, obs: r.sample_quantiles, slope: r.slope, intercept: r.intercept, band: r.band, orientation: optsOf(c).orientation }),
      c.geometry,
    );
  });
});

describe("q-q: the stage sends and exports the fixture's requests", () => {
  it.each(Object.keys(FIX))("%s", async (name) => {
    const hook = await qqStage(name);
    const c = FIX[name];
    expect(requests.at(-1)!.path).toBe("/api/statplots/qq");
    expect(requests.at(-1)!.body).toEqual(c.stats_request); // the excluded row (999) is in neither
    const d = hook.result.current.draw;
    if (d?.mode !== "qq") throw new Error("not a qq draw");
    expect(d.theo).toEqual(c.response.theoretical_quantiles);
    expect(noPalette(await exported(hook))).toEqual({ ...c.export_request, filename: "qq_v" });
  });

  it("the export carries the fixture's data, dist3, labels and the screen's x / y titles", async () => {
    const hook = await qqStage("quartile_order_data_x");
    const spec = noPalette(await exported(hook)) as Record<string, unknown>;
    const want = FIX.quartile_order_data_x.export_request;
    expect(spec.data).toEqual(FIXTURE.data);
    expect(spec.dist3).toEqual(want.dist3);
    expect([spec.kind, spec.dist, spec.x_label, spec.y_label]).toEqual(["qq", "norm", "Sample quantiles (v)", "Theoretical quantiles (norm)"]);
  });

  it("a default plot sends and exports exactly as before (no dist2Extra, no line / band fields)", async () => {
    const hook = await qqStage("default", false);
    expect(requests.at(-1)!.body).toEqual({ data: FIXTURE.data, dist: "logistic" });
    expect(useApp.getState().statPicks).toEqual({ mode: "qq", dist: "logistic" });
    const spec = (await exported(hook)) as unknown as Record<string, unknown>;
    expect(spec.dist3).toEqual({ type: "qq", orientation: "theory", line: "ls" }); // the route's defaults, spelled out
    expect(spec.x_label).toBe("Theoretical quantiles (logistic)");
  });
});

describe("q-q: the canvas draws the fixture vertices", () => {
  it.each(Object.keys(FIX))("%s", async (name) => {
    const hook = await qqStage(name);
    const d = hook.result.current.draw;
    if (d?.mode !== "qq") throw new Error("not a qq draw");
    const arcs: number[][] = [];
    const strokes: number[][][] = [];
    const texts: string[] = [];
    let cur: number[][] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(_t, k: string) {
        if (k === "arc") return (...a: number[]) => arcs.push(a);
        if (k === "beginPath") return () => { cur = []; };
        if (k === "moveTo" || k === "lineTo") return (...a: number[]) => cur.push(a);
        if (k === "stroke") return () => strokes.push(cur);
        if (k === "fillText") return (t: string) => texts.push(t);
        return () => ({ width: 10 });
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400 } as HTMLElement, d);
    const geo = FIX[name].geometry;
    const r = plotRect(600, 400, d);
    // an affine map per axis from the fixture's coordinates to pixels: fit it on the points, check the rest
    const px = arcs.map((a) => a[0]);
    const py = arcs.map((a) => a[1]);
    expect(arcs.length).toBe(geo.points.length);
    const fit = (u: number[], v: number[]) => {
      const n = u.length;
      const mu = u.reduce((s, x) => s + x, 0) / n;
      const mv = v.reduce((s, x) => s + x, 0) / n;
      const a = u.reduce((s, x, i) => s + (x - mu) * (v[i] - mv), 0) / u.reduce((s, x) => s + (x - mu) ** 2, 0);
      return (x: number) => mv + a * (x - mu);
    };
    const mx = fit(geo.points.map((p) => p[0]), px);
    const my = fit(geo.points.map((p) => p[1]), py);
    expect(px.every((x) => x >= r.x - 1 && x <= r.x + r.w + 1) && py.every((y) => y >= r.y - 1 && y <= r.y + r.h + 1)).toBe(true);
    const edges = [geo.line, ...(geo.lower && geo.upper ? [geo.lower, geo.upper] : [])];
    const mine = strokes.slice(-edges.length); // the axes' ticks are stroked first
    edges.forEach((vs, k) => {
      expect(mine[k].length).toBe(vs.length);
      vs.forEach(([x, y], i) => {
        // the reference line is drawn the whole padded theoretical axis: only its slope is pinned
        if (k > 0) {
          expect(mine[k][i][0]).toBeCloseTo(mx(x), 6);
          expect(mine[k][i][1]).toBeCloseTo(my(y), 6);
        }
      });
    });
    const swapped = FIX[name].export_request.dist3.orientation === "data";
    expect(texts).toEqual(expect.arrayContaining(swapped ? ["Sample quantiles (v)", `Theoretical quantiles (${d.dist})`] : [`Theoretical quantiles (${d.dist})`, "Sample quantiles (v)"]));
    // the line passes through the fixture's points' fitted line: its pixel slope matches
    const [[lx0, ly0], [lx1, ly1]] = mine[0];
    const [[gx0, gy0], [gx1, gy1]] = geo.line;
    expect((ly1 - ly0) / (lx1 - lx0)).toBeCloseTo(((my(gy1) - my(gy0)) / (mx(gx1) - mx(gx0))) || 0, 4);
  });
});

describe("q-q: options are saved, validated and refused with one voice", () => {
  it("a real save and reopen keeps them as a gated v10 field; malformed saved values read as the defaults", async () => {
    await qqStage("quartile_order_data_x");
    const st = useApp.getState();
    const text = serializeWorkspace({ ...st, plotWindows: st.windowsForSave() });
    expect(JSON.parse(text).version).toBe(10); // rc2 (reads 1-9) refuses the file rather than dropping the options
    useApp.setState({ statPicks: {}, datasets: [] });
    useApp.getState().loadWorkspace(parseWorkspace(text));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ qq: optsOf(FIX.quartile_order_data_x) });
    expect(cleanQQOpts({ orientation: "up", line: "median", band: { method: "order", level: 1.2 } })).toBeUndefined();
    expect(cleanQQOpts({ band: { method: "wald", level: 0.9 }, line: "x" })).toEqual({ band: { method: "wald", level: 0.9 } });
    expect(cleanDist2Extra({ qq: 5 })).toEqual({});
  });

  it("a Wald band under another distribution is refused by the route with its reason, nothing drawn", async () => {
    load("logistic");
    respond = () => ({ detail: "the normal-theory (Wald) band is defined for the normal distribution only" });
    const hook = renderHook(() => useWiredStage());
    act(() => hook.result.current.setDist2Extra({ qq: { band: { method: "wald", level: 0.95 } } }));
    await waitFor(() => expect(hook.result.current.error).toMatch(/Wald/));
    expect(hook.result.current.draw).toBeNull();
  });

  it("clearing the last option removes the saved object", async () => {
    const hook = await qqStage("quartile_order_data_x");
    act(() => hook.result.current.setDist2Extra({ qq: undefined }));
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });
});
