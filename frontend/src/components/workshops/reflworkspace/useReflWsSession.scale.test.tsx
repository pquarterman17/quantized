// The scale the workspace starts at: the intensity the bound data file states, on every way data get bound, and a
// scale the user (or a restored fit) owns is never taken back. Driven through the real session hook and store.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reflPresets } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { TEST_PRESETS, xrrDataset } from "../reflectivity/reflFit.testkit";
import { decodeWsModel } from "../reflectivity/reflFitWsCodec";
import { setSetFree } from "../../../lib/reflWsSetSharing";
import { useBoth } from "./reflWsHarness.testkit";
import { removeSet } from "./reflWsDataOps";
import type { LibraryGroup } from "./reflWsGroups";
import { useReflWsLive } from "./useReflWsLive";
import { useReflWsSettings } from "./useReflWsSettings";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn(), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));

const withIntensity = (id: string, intensity?: number): Dataset => {
  const d = xrrDataset(id);
  return { ...d, name: `${id}.dat`, data: { ...d.data, metadata: { ...d.data.metadata, ...(intensity === undefined ? {} : { intensity }) } } } as Dataset;
};
const realResolve = useApp.getState().resolveDataset;
const A = withIntensity("a", 0.8628);
const B = withIntensity("b", 0.5);
const NONE = withIntensity("n");
const model = () => useReflWorkspace.getState().model!;
const scale = () => model().globals.scale.value;
/** The library group "+ Data set" offers for one file. */
const group = (id: string): LibraryGroup => {
  const f = useApp.getState().datasets.find((d) => d.id === id) as Dataset;
  return { key: id, name: id, files: [f], sets: 1 };
};

async function mount(active: string) {
  useApp.setState({ activeId: active });
  const view = renderHook(() => useBoth());
  await waitFor(() => expect(view.result.current.session.model?.data.length).toBeGreaterThan(0));
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reflPresets).mockResolvedValue({ presets: TEST_PRESETS });
  useReflWsLive.getState().clear();
  useReflWsSettings.getState().reset();
  useReflWorkspace.setState({ model: null, selectedLayerId: null, selectedSample: "S1" });
  useApp.setState({ datasets: [A, B, NONE], activeId: "a", status: "", fitOverlay: null, reflectivitySeed: null, resolveDataset: realResolve });
});

describe("the starting scale", () => {
  it("opening the workspace on an imported file starts at the file's intensity", async () => {
    await mount("a");
    await waitFor(() => expect(scale()).toBe(0.8628));
    expect(model().globals.scaleSource).toBe("file");
    expect(model().globals.scale.vary).toBe(false);
  });

  it("choosing another data set reseeds a seeded value; a file with none puts it back to 1", async () => {
    const { result } = await mount("a");
    await waitFor(() => expect(scale()).toBe(0.8628));
    act(() => result.current.session.dataEdits.pickDataset("b"));
    await waitFor(() => expect(scale()).toBe(0.5));
    act(() => result.current.session.dataEdits.pickDataset("n"));
    await waitFor(() => expect(scale()).toBe(1));
    expect(model().globals.scaleSource).toBe("default");
  });

  it("a typed scale survives choosing, rebinding and Add data set", async () => {
    const { result } = await mount("a");
    await waitFor(() => expect(scale()).toBe(0.8628));
    act(() => useReflWorkspace.getState().setGlobal("scale", { value: 2.5 }));
    act(() => result.current.session.dataEdits.pickDataset("b"));
    act(() => result.current.session.dataEdits.addGroup(group("n")));
    act(() => result.current.session.dataEdits.pickDataset("n"));
    expect(scale()).toBe(2.5);
    expect(model().globals.scaleSource).toBeUndefined();
  });

  it("a typed 1 is the user's too (not mistaken for an untouched scale)", async () => {
    const { result } = await mount("n");
    act(() => useReflWorkspace.getState().setGlobal("scale", { value: 1.0000001 }));
    act(() => useReflWorkspace.getState().setGlobal("scale", { value: 1 }));
    act(() => result.current.session.dataEdits.pickDataset("a"));
    expect(scale()).toBe(1);
  });

  it("Add data set with a second file that states another intensity keeps one scale and says why", async () => {
    const second = withIntensity("c", 0.7);
    useApp.setState({ datasets: [A, second] });
    const { result } = await mount("a");
    await waitFor(() => expect(scale()).toBe(0.8628));
    act(() => result.current.session.dataEdits.addGroup(group("c")));
    await waitFor(() => expect(scale()).toBe(1));
    expect(result.current.session.scaleNote).toMatch(/not all state the same intensity/);
    act(() => result.current.session.dataEdits.edit((m) => removeSet(m, "S2")));
    await waitFor(() => expect(scale()).toBe(0.8628));
    expect(result.current.session.scaleNote).toBeNull();
  });

  it("a lazy file seeds once it is fetched", async () => {
    const lazy = { ...withIntensity("l", 0.6), pending: {}, data: { ...A.data, labels: [], values: [], metadata: {} } } as unknown as Dataset;
    // As the real resolveDataset does: the fetched data set replaces the lazy one in the library.
    const resolveDataset = async (id: string): Promise<Dataset | undefined> => {
      if (id !== "l") return undefined;
      const full = withIntensity("l", 0.6);
      useApp.setState({ datasets: [NONE, full] });
      return full;
    };
    useApp.setState({ datasets: [NONE, lazy], resolveDataset });
    const { result } = await mount("n");
    act(() => result.current.session.dataEdits.pickDataset("l"));
    await waitFor(() => expect(scale()).toBe(0.6));
  });

  it("reopening a saved fit or draft: its own scale wins (the stored model has no source)", async () => {
    await mount("a");
    await waitFor(() => expect(scale()).toBe(0.8628));
    const stored = decodeWsModel(JSON.parse(JSON.stringify({ ...model(), globals: { ...model().globals, scale: { ...model().globals.scale, value: 2.2 } } })));
    expect(stored.globals.scaleSource).toBeUndefined();
    act(() => useReflWorkspace.getState().setModel(stored));
    expect(scale()).toBe(2.2);
    // a saved fit that ran at the file's own value stays there when a different file is bound after
    act(() => useReflWorkspace.getState().setModel(decodeWsModel(JSON.parse(JSON.stringify(model())))));
    expect(scale()).toBe(2.2);
  });
});

describe("a scale estimated from counts", () => {
  /** A scan in counts per second with a plateau of `level`. */
  const cps = (id: string, level: number): Dataset => {
    const d = xrrDataset(id);
    return { ...d, data: { ...d.data, units: ["cps", "cps", ""], values: d.data.values.map((r, i) => [i < 4 ? level * (1 - i / 20) : level / 100, 1, r[2]]) } } as Dataset;
  };

  it("the user holds it: excluding a point neither moves it nor sets it to fit again", async () => {
    useApp.setState({ datasets: [cps("c", 1000)] });
    const { result } = await mount("c");
    await waitFor(() => expect(model().globals.scale).toMatchObject({ vary: true }));
    const start = scale();
    expect(start).toBeCloseTo(925, 9);
    act(() => result.current.session.dataEdits.edit((m) => setSetFree(m, "scale", false))); // the Fit box
    act(() => useApp.getState().setRowsExcluded("c", [0]));
    expect(model().globals.scale).toMatchObject({ value: start, vary: false });
    // Fitted again, it follows the data again.
    act(() => result.current.session.dataEdits.edit((m) => setSetFree(m, "scale", true)));
    act(() => useApp.getState().setRowsExcluded("c", [1]));
    await waitFor(() => expect(scale()).not.toBe(start));
    expect(model().globals.scale.vary).toBe(true);
  });

  it("a normalised file that states 1 beside a scan in counts per second: the scale stays 1 and it is said", async () => {
    useApp.setState({ datasets: [withIntensity("one", 1), cps("c", 3e6)] });
    const { result } = await mount("one");
    act(() => result.current.session.dataEdits.addGroup(group("c")));
    await waitFor(() => expect(result.current.session.scaleNote).toMatch(/not all state the same intensity/));
    expect(scale()).toBe(1);
  });
});

describe("a user-entered scale is never lost, in any order", () => {
  type Op = "a" | "b" | "none" | "add" | "type" | "free" | "restore" | "remove";
  const OPS: Op[] = ["a", "b", "none", "add", "type", "free", "restore", "remove"];
  const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`random bind / edit / rebind / restore, seed ${seed}`, async () => {
      const next = rng(seed);
      const { result } = await mount("n");
      const edits = result.current.session.dataEdits;
      let owned: number | null = null; // a value the user (or a restored fit) put there
      for (let step = 0; step < 40; step++) {
        const op = OPS[Math.floor(next() * OPS.length)];
        act(() => {
          if (op === "a") edits.pickDataset("a");
          else if (op === "b") edits.pickDataset("b");
          else if (op === "none") edits.pickDataset("n");
          else if (op === "add") edits.addGroup(group("b"));
          else if (op === "remove") edits.edit((m) => removeSet(m, m.samples[m.samples.length - 1].id));
          else if (op === "type") {
            owned = 1 + Math.floor(next() * 100) / 10;
            useReflWorkspace.getState().setGlobal("scale", { value: owned });
          } else if (op === "free") {
            useReflWorkspace.getState().setGlobal("scale", { vary: !model().globals.scale.vary });
            owned = scale();
          } else {
            owned = 3 + Math.floor(next() * 10) / 10;
            const { scaleSource: _s, ...g } = model().globals;
            useReflWorkspace.getState().setModel({ ...model(), globals: { ...g, scale: { ...g.scale, value: owned } } });
          }
        });
        if (op === "remove" && model().data.length === 0) act(() => edits.pickDataset("n"));
        if (owned !== null) {
          expect(scale(), `step ${step} after ${op}`).toBe(owned);
          expect(model().globals.scaleSource).toBeUndefined();
        } else {
          const files = [...new Set(model().data.map((d) => d.channel.datasetId))];
          const values = files.map((f) => ({ a: 0.8628, b: 0.5, n: undefined })[f as "a"]);
          const agree = values.every((v) => v !== undefined) && new Set(values).size === 1;
          expect(scale(), `step ${step} after ${op}`).toBe(agree && values.length ? values[0] : 1);
        }
      }
    });
  }
});
