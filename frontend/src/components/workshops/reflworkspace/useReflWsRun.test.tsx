// The run hook against a stubbed fetch: job start, poll, cancel, the request it
// sends, the saved record, report / curves / figure actions and Apply.

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import mock from "../../../../../tests/fixtures/refl_ws_mock_fit.json";
import { recordsFor } from "../reflectivity/reflFitRecord";
import { xrrDataset } from "../reflectivity/reflFit.testkit";
import { DEFAULT_SETTINGS } from "../reflectivity/reflFitData";
import { useApp } from "../../../store/useApp";
import { starterModel } from "./reflWsModelOps";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsRun, type ReflWsRunPlan } from "./useReflWsRun";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
const { reportEmit } = vi.hoisted(() => ({ reportEmit: vi.fn() }));
vi.mock("../../../lib/api/report", () => ({ reportEmit }));

const bind = { datasetId: "xrr", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: "none" as const };
const PARAMS = [{ name: "L1.thickness", value: 300, vary: true, min: 100, max: 400, tie: null }];
function plan(over: Partial<ReflWsRunPlan> = {}): ReflWsRunPlan {
  return {
    request: { parameters: PARAMS, channels: [{}, { stack: "S2" }] },
    bindings: [bind, bind],
    settings: { ...DEFAULT_SETTINGS },
    model: { layers: [{ preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 }, { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 }], radiation: "neutron" },
    ...over,
  } as ReflWsRunPlan;
}

const fake = (body: unknown): Response => ({ ok: true, status: 200, statusText: "OK", headers: new Headers(), json: () => Promise.resolve(body) }) as unknown as Response;

function serve(statuses: string[] = ["done"]) {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  const queue = [...statuses];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (u.endsWith("/fit/job")) return Promise.resolve(fake({ job_id: "j1" }));
      if (u.endsWith("/cancel")) {
        queue.splice(0, queue.length, "cancelled");
        return Promise.resolve(fake({ status: "cancelled" }));
      }
      if (u.endsWith("/result")) return Promise.resolve(fake({ result: mock }));
      const status = queue.length > 1 ? (queue.shift() as string) : queue[0];
      return Promise.resolve(fake({ id: "j1", status, progress: status === "done" ? 1 : 0.3, message: "" }));
    }),
  );
  return calls;
}

beforeEach(() => {
  useReflWsLive.getState().clear();
  useApp.setState({ datasets: [xrrDataset()], pages: [], editableFigures: [] });
  reportEmit.mockReset();
  reportEmit.mockResolvedValue({ report: { sections: [] } });
});
afterEach(() => vi.unstubAllGlobals());

describe("useReflWsRun", () => {
  it("starts the job with the fringe seed ON and each channel's sample, then keeps the result and a record", async () => {
    const calls = serve();
    const { result } = renderHook(() => useReflWsRun(plan()));
    expect(result.current.strategy).toBe("fringes");
    await act(async () => {
      await result.current.run();
    });
    const start = calls.find((c) => c.url.endsWith("/fit/job"))!;
    const body = start.body as { seed_from_fringes?: boolean; channels: { stack?: string; q: number[] }[]; weighting: string; parameters: unknown[] };
    expect(body.seed_from_fringes).toBe(true);
    expect(body.channels.map((c) => c.stack)).toEqual([undefined, "S2"]);
    expect(body.channels[0].q.length).toBeGreaterThan(0);
    expect(body.weighting).toBe("dr");
    expect(body.parameters).toEqual(PARAMS);
    expect(result.current.error).toBeNull();
    expect(result.current.result?.n_points).toBe(480);
    expect(result.current.stale).toBe(false);
    expect(result.current.liveRecord?.curves?.channels).toHaveLength(4);
    expect(recordsFor(useApp.getState().datasets[0])).toHaveLength(1);
    expect(result.current.busy).toBe(false);
  });

  it("saves a fit of two samples as a version 2 record that names each channel's sample, and keeps it when the workspace is left and reopened", async () => {
    serve();
    const model = starterModel(TEST_PRESETS, "neutron");
    const ws = { ...model, samples: [...model.samples, { id: "S2" as const, label: "Sample 2" }], data: [{ channel: bind, sample: "S1" as const }, { channel: bind, sample: "S2" as const }] };
    const compiled = { params: [{ name: "L1.thickness", value: 300, vary: true, min: 100, max: 400, tie: null }], channels: [{ binding: bind, stack: null }, { binding: bind, stack: "S2" as const }] };
    const p = plan({ workspace: { model: ws, compiled } });
    const first = renderHook(() => useReflWsRun(p));
    await act(async () => void (await first.result.current.run()));
    expect(first.result.current.error).toBeNull();
    const rec = first.result.current.liveRecord!;
    expect(rec.version).toBe(2);
    expect(rec.request.channels.map((c) => (c as { sample?: string }).sample)).toEqual(["S1", "S2"]);
    expect(rec.curves?.channels.map((c) => c.set)).toEqual(["S1", "S1", "S2", "S2"]);
    first.unmount();
    const again = renderHook(() => useReflWsRun(p));
    expect(again.result.current.result?.n_points).toBe(480);
    expect(again.result.current.liveRecord?.id).toBe(rec.id);
    expect(again.result.current.stale).toBe(false);
  });

  it("sends several starts or the global search instead of the fringe seed", async () => {
    const calls = serve();
    const { result } = renderHook(() => useReflWsRun(plan()));
    act(() => result.current.setStarts(4));
    await act(async () => void (await result.current.run()));
    expect(calls.find((c) => c.url.endsWith("/fit/job"))!.body).toMatchObject({ starts: 4, seed: 0 });
    expect(calls.find((c) => c.url.endsWith("/fit/job"))!.body).not.toHaveProperty("seed_from_fringes");
    act(() => {
      result.current.setStarts(1);
      result.current.setStrategy("global");
    });
    await act(async () => void (await result.current.run()));
    const last = [...calls].reverse().find((c) => c.url.endsWith("/fit/job"))!;
    expect(last.body).toMatchObject({ global_search: true });
  });

  it("sends no iteration budget at the default and max_nfev once raised", async () => {
    const calls = serve();
    const { result } = renderHook(() => useReflWsRun(plan()));
    await act(async () => void (await result.current.run()));
    expect(calls.find((c) => c.url.endsWith("/fit/job"))!.body).not.toHaveProperty("max_nfev");
    act(() => result.current.setMaxNfev(500));
    await act(async () => void (await result.current.run()));
    const last = [...calls].reverse().find((c) => c.url.endsWith("/fit/job"))!;
    expect(last.body).toMatchObject({ max_nfev: 500 });
  });

  it("cancels the server's job and ends without a result", async () => {
    const calls = serve(["running"]);
    const { result } = renderHook(() => useReflWsRun(plan()));
    let done!: Promise<void>;
    act(() => {
      done = result.current.run();
    });
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/api/jobs/j1"))).toBe(true));
    expect(result.current.busy).toBe(true);
    act(() => result.current.cancel());
    await act(async () => void (await done));
    expect(calls.some((c) => c.url.endsWith("/cancel") && c.method === "POST")).toBe(true);
    expect(result.current.result).toBeNull();
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("goes out of date when the parameters change, and refuses to apply", async () => {
    serve();
    let current = plan();
    const { result, rerender } = renderHook(() => useReflWsRun(current));
    await act(async () => void (await result.current.run()));
    const values = result.current.applyToModel();
    expect(values?.["L1.thickness"]).toBeCloseTo(310.002, 6);
    expect(values).not.toHaveProperty("S2.L1.roughness"); // derived
    rerender(); // the applied model is what the result now describes: the stamp moves to it
    current = plan({ request: { parameters: [{ ...PARAMS[0], value: 250 }], channels: [{}, { stack: "S2" }] } } as Partial<ReflWsRunPlan>);
    rerender();
    expect(result.current.stale).toBe(true);
    let applied: unknown = "unset";
    act(() => {
      applied = result.current.applyToModel();
    });
    expect(applied).toBeNull();
    expect(result.current.error).toMatch(/out of date/);
  });

  it("adds the fit to the report, adds its curves once and sends it to a figure page", async () => {
    serve();
    const { result } = renderHook(() => useReflWsRun(plan()));
    await act(async () => void (await result.current.run()));
    await act(async () => void (await result.current.addToReport()));
    expect(reportEmit).toHaveBeenCalledTimes(1);
    expect(reportEmit.mock.calls[0][0]).toMatchObject({ kind: "refl_fit" });
    const before = useApp.getState().datasets.length;
    let ids: string[] = [];
    act(() => {
      ids = result.current.addCurves();
    });
    expect(ids.length).toBe(4 + 4 + 1); // four channels, four SLD profiles, and the one offset worksheet of the four data sets
    expect(useApp.getState().datasets.length).toBe(before + ids.length);
    act(() => void result.current.addCurves());
    expect(useApp.getState().datasets.length).toBe(before + ids.length);
    act(() => result.current.sendToFigure());
    expect(useApp.getState().pages).toHaveLength(1);
  });

  it("DREAM for a saved version 2 fit takes each channel's sample from the record, so a reopened multi-sample fit can be sampled", async () => {
    serve();
    const model = starterModel(TEST_PRESETS, "neutron");
    const ws = { ...model, samples: [...model.samples, { id: "S2" as const, label: "Sample 2" }], data: [{ channel: bind, sample: "S1" as const }, { channel: bind, sample: "S2" as const }] };
    const compiled = { params: [{ name: "L1.thickness", value: 300, vary: true, min: 100, max: 400, tie: null }], channels: [{ binding: bind, stack: null }, { binding: bind, stack: "S2" as const }] };
    const { result } = renderHook(() => useReflWsRun(plan({ workspace: { model: ws, compiled } })));
    await act(async () => void (await result.current.run()));
    const live = result.current.liveRecord!;
    expect(live.version).toBe(2);
    expect(result.current.dreamBlocked(live)).toBeNull();
    expect(result.current.dreamBlocked({ ...live, id: "other" })).toBeNull(); // the record carries its samples
    expect((live.request.channels as { sample?: string }[]).map((c) => c.sample)).toEqual(["S1", "S2"]);
  });
});
