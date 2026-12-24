// Every request the workspace builds from a model carries its repeat groups. A path that dropped them would draw
// or fit a model with one period, so (1) the list of files that call the reflectivity routes is pinned here, and (2)
// each path is run on a model with a group and its body is read.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reflDream, reflEvaluate, reflFit, reflPresets, reflSimulate, reflSldProfile, reflSplineSld } from "../../../lib/api/reflectivity";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { restoreResolve } from "../workbench/pendingBook.testkit";
import { fitResponse, TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { decodeRecord, decodeRecordUpTo } from "../reflectivity/reflFitRecord";
import { fromRecord } from "./reflWsFromLegacy";
import { useBoth } from "./reflWsHarness.testkit";
import { starterModel } from "./reflWsModelOps";
import { modelRequest, simulateToLibrary, sldProfileToLibrary, DEFAULT_GRID } from "./reflWsSimulate";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";
import { insertSuperlattice } from "../../../lib/reflWsRepeatOps";
import { periodLayers } from "./SuperlatticeForm";
import type { WsModel } from "./reflWsTypes";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflEvaluate: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn(), reflDream: vi.fn(), reflSplineSld: vi.fn(), pollReflJob: vi.fn(), cancelReflJob: vi.fn(), ReflJobCancelled: class extends Error {} }));
vi.mock("../../../store/commitModelOutput", () => ({ addModelOutput: vi.fn() }));

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "..");
const ROUTES = ["reflFit", "reflSimulate", "reflSldProfile", "reflDream", "reflEvaluate"];

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.|\.testkit\./.test(name) && !full.includes(join("lib", "api"))) out.push(full);
  }
  return out;
}

describe("every caller of the reflectivity model routes", () => {
  it("is listed here, so a new one cannot skip the repeats", () => {
    const found: Record<string, string[]> = {};
    for (const file of sources(SRC)) {
      const text = readFileSync(file, "utf8");
      for (const route of ROUTES) {
        const calls = text.match(new RegExp(`\\b${route}\\(`, "g"));
        if (calls) (found[relative(SRC, file).replace(/\\/g, "/")] ??= []).push(`${route}×${calls.length}`);
      }
    }
    // When this fails: the new caller must send `repeats` (see the tests below), then be added here.
    expect(found).toEqual({
      "components/workshops/reflectivity/useReflDream.ts": ["reflDream×1"],
      "components/workshops/reflworkspace/reflWsSimulate.ts": ["reflSimulate×1", "reflSldProfile×1"],
      "components/workshops/reflworkspace/useReflWsPreview.ts": ["reflEvaluate×2"],
      "components/workshops/reflworkspace/useReflWsRun.ts": ["reflFit×1"],
    });
  });
});

const XRR = xrrDataset("xrr");
const store = () => useReflWorkspace.getState();
const GROUP = [{ first: 1, last: 2, count: 20 }];

/** The starter model with a two-layer period of 20 inserted above the film (rows 1 and 2) and a top roughness. */
function withGroup(m: WsModel): WsModel {
  const r = insertSuperlattice(m, "A", m.layers[0].id, periodLayers([{ material: "Nickel", thickness: 30, roughness: 3 }, { material: "Titanium", thickness: 15, roughness: 2 }], TEST_PRESETS, "xray"), 20);
  if (typeof r === "string") throw new Error(r);
  return r.model;
}

beforeEach(() => {
  vi.clearAllMocks();
  restoreResolve();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  vi.mocked(reflSimulate).mockResolvedValue({ q: [0.01, 0.02], r: [1, 0.9] });
  vi.mocked(reflSldProfile).mockResolvedValue({ z: [0, 1], sld: [0, 1] });
  vi.mocked(reflFit).mockResolvedValue(fitResponse());
  vi.mocked(reflEvaluate).mockResolvedValue({ curves: [], sld_profiles: [], weighting: "dr", n_points: 0, chi2: null, reduced_chi2: null, sum_sq_log: null, reduced_sum_sq_log: null, warnings: [] });
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [XRR], activeId: "xrr", status: "", fitOverlay: null, reflectivitySeed: null, plotWindows: [] });
});
afterEach(cleanup);

async function mount() {
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.session.model?.data).toHaveLength(1));
  act(() => useReflWorkspace.setState({ model: withGroup(store().model!) }));
  return view;
}

describe("a model with a repeat group", () => {
  it("fit, multistart and the saved record carry the group; the top roughness is a parameter", async () => {
    const view = await mount();
    const g = store().model!.repeats![0].id;
    const { setTopInterface } = await import("../../../lib/reflWsRepeatOps");
    act(() => useReflWorkspace.setState({ model: setTopInterface(store().model!, "A", g, true) }));
    await act(async () => {
      await view.result.current.fit.run();
    });
    const body = vi.mocked(reflFit).mock.calls[0][0];
    expect(body.repeats).toEqual(GROUP);
    expect(body.parameters.map((p) => p.name)).toContain("repeat1.top_roughness");
    // one parameter per listed layer: the 20 periods share them
    expect(body.parameters.filter((p) => /^L\d+\.thickness$/.test(p.name))).toHaveLength(3);
    const rec = view.result.current.fit.liveRecord!;
    expect(rec.version).toBe(3);
    expect(rec.request.repeats).toEqual(GROUP);
    expect(rec.model.ws?.repeats?.[0].count).toBe(20);
    // stored and read back: groups and the top roughness survive; a reader that stops at version 2 skips it
    const stored = JSON.parse(JSON.stringify(rec));
    expect(decodeRecordUpTo(stored, 2)).toBeNull();
    const back = decodeRecord(stored)!;
    expect(back.request.repeats).toEqual(GROUP);
    const restored = fromRecord(back, [XRR], TEST_PRESETS);
    if (typeof restored === "string") throw new Error(restored);
    expect(restored.model.repeats).toEqual(store().model!.repeats);
    expect(restored.model.repeats![0].topRoughness).toBeDefined();
    // a hand-edited record whose group names a layer that is not there is skipped, not opened as a model without groups
    const bad = JSON.parse(JSON.stringify(stored));
    bad.model.ws.repeats[0].layerIds = ["nope"];
    expect(decodeRecord(bad)).toBeNull();
    // several starting points: the same body path
    vi.mocked(reflFit).mockClear();
    act(() => view.result.current.session.run.setStarts(3));
    await act(async () => {
      await view.result.current.fit.run();
    });
    expect(vi.mocked(reflFit).mock.calls[0][0]).toMatchObject({ starts: 3, repeats: GROUP });
  });

  it("DREAM sends the record's groups", async () => {
    const view = await mount();
    await act(async () => {
      await view.result.current.fit.run();
    });
    vi.mocked(reflDream).mockRejectedValue(new Error("stop"));
    await act(async () => {
      await view.result.current.session.run.runDream(view.result.current.fit.liveRecord!);
    });
    expect(vi.mocked(reflDream).mock.calls[0][0].repeats).toEqual(GROUP);
  });

  it("the preview is evaluated with the same body a fit sends, group included", async () => {
    const view = await mount();
    // Wait for the evaluation OF THE GROUPED MODEL: one of the model without the group may already have gone out.
    await vi.waitFor(() => expect(vi.mocked(reflEvaluate).mock.calls.at(-1)?.[0].repeats).toEqual(GROUP));
    const body = vi.mocked(reflEvaluate).mock.calls.at(-1)![0];
    await act(async () => {
      await view.result.current.fit.run();
    });
    const fit = vi.mocked(reflFit).mock.calls[0][0];
    const { starts: _s, seed: _d, seed_from_fringes: _f, global_search: _g, max_nfev: _m, ...sameAsRun } = fit;
    expect(body).toEqual(sameAsRun);
  });

  it("simulate and SLD profile to the library carry the group, counted in rows after a graded layer is written out", async () => {
    const model = withGroup(starterModel(TEST_PRESETS, "xray"));
    await simulateToLibrary(model, TEST_PRESETS, DEFAULT_GRID);
    expect(vi.mocked(reflSimulate).mock.calls[0][0].repeats).toEqual([{ first: 1, last: 2, count: 20 }]);
    await sldProfileToLibrary(model, TEST_PRESETS);
    expect(vi.mocked(reflSldProfile).mock.calls[0][0].repeats).toEqual([{ first: 1, last: 2, count: 20 }]);
    // graded first member of the period: 4 slabs, so the block runs over rows 1..5
    vi.mocked(reflSplineSld).mockResolvedValue({ z: [], sld: [], layers: [[0, 0], [10, 1e-6], [10, 2e-6], [10, 3e-6], [10, 4e-6], [0, 0]] });
    const graded = { ...model, layers: model.layers.map((l, i) => (i === 1 ? { ...l, graded: { knots: [1e-6, 2e-6], method: "pchip" as const } } : l)) };
    const req = await modelRequest(graded, TEST_PRESETS);
    expect(req.repeats).toEqual([{ first: 1, last: 5, count: 20 }]);
  });
});
