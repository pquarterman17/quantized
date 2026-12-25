// Lane RP: a USER edit made while a recalc pass runs must not be lost. The
// engine used to drop every touchDataset during a pass (the pass's own writes
// must not re-mark), so a derived worksheet the pass had already re-derived
// from the pre-edit source ended the pass "Current" over stale numbers.
// Every race is forced: the pass is held inside a gated applyCorrections.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset, DataStruct } from "../lib/types";

vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  applyCorrections: vi.fn(async ({ dataset }: { dataset: DataStruct }) => structuredClone(dataset)),
}));
import { applyCorrections } from "../lib/api";
import { createSignalWorksheetFromApp } from "./signalWorksheetCommand";
import { useApp } from "./useApp";

const data = (values: number[]): DataStruct => ({
  time: values.map((_, i) => i), values: values.map((v) => [v]), labels: ["y"], units: [""], metadata: {},
});
const SRC: Dataset = { id: "src", name: "Film", data: data([1, 2, 3, 4]) };
const OTHER: Dataset = { id: "other", name: "Other", data: data([10, 20, 30, 40]) };
const st = () => useApp.getState();
const recipe = (source: string) => ({
  kind: "signal-correction" as const, version: 1 as const, operation: "Smooth", xUnit: "",
  channels: [{ index: 0, label: "y", unit: "" }],
  params: { signalChannels: [0], smoothEnabled: true, smoothMethod: "moving", smoothWindow: 2 },
  source,
});

function editSource(values: number[]): void {
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === "src" ? { ...d, data: data(values) } : d)) }));
  st().touchDataset("src");
}

/** Linked sheets L (of src) and M (of other), both stale; the pass is held
 *  inside M's recompute, AFTER L was re-derived from the pre-edit source. */
async function heldPass(mode: "auto" | "manual" | "off") {
  useApp.setState({ datasets: [OTHER, SRC], activeId: "src", recalcMode: "manual" });
  const l = await createSignalWorksheetFromApp("src", recipe("src") as never);
  const m = await createSignalWorksheetFromApp("other", recipe("other") as never);
  if (!l || !m) throw new Error("setup");
  useApp.setState({ staleDatasets: [l, m], recalcMode: mode });
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const started = new Promise<void>((r) => { entered = r; });
  vi.mocked(applyCorrections).mockClear();
  vi.mocked(applyCorrections).mockImplementation(async ({ dataset }) => {
    if (dataset.values[0]![0] === 10) { entered(); await gate; }
    return structuredClone(dataset);
  });
  const pass = st().recalcNow();
  await started;
  return { l, m, release, pass };
}

beforeEach(() => {
  useApp.setState({
    datasets: [SRC], activeId: "src", analysisResults: [], history: [], future: [], selection: null,
    staleDatasets: [], staleFits: [], recalcMode: "manual", status: "",
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.mocked(applyCorrections).mockReset();
  vi.mocked(applyCorrections).mockImplementation(async ({ dataset }) => structuredClone(dataset));
});

describe("a user edit made while a recalc pass runs", () => {
  it("Manual: marks the already re-derived sheet stale instead of leaving it Current", async () => {
    const { l, m, release, pass } = await heldPass("manual");
    // L was re-derived from the pre-edit source and is Current right now.
    expect(st().staleDatasets).not.toContain(l);
    editSource([5, 6, 7, 8]);
    release();
    await pass;
    expect(st().staleDatasets).toContain(l);
    expect(st().staleDatasets).not.toContain(m); // the pass's own sheet settled
  });

  it("Auto: the edit re-runs L after the pass (one debounced pass), with no loop", async () => {
    const { l, release, pass } = await heldPass("auto");
    vi.useFakeTimers();
    editSource([5, 6, 7, 8]);
    editSource([5, 6, 7, 9]); // a burst of edits coalesces
    release();
    await pass;
    expect(st().staleDatasets).toContain(l);
    vi.mocked(applyCorrections).mockClear();
    await vi.advanceTimersByTimeAsync(400);
    await vi.waitFor(() => expect(st().staleDatasets).toEqual([]));
    expect(applyCorrections).toHaveBeenCalledTimes(1); // only L, once
    expect(st().datasets.find((d) => d.id === l)!.data.values[0]![0]).toBe(5);
    await vi.advanceTimersByTimeAsync(2000); // the re-run's own writes scheduled nothing
    expect(applyCorrections).toHaveBeenCalledTimes(1);
  });

  it("None: a mode switched to None mid-pass tracks nothing when the edit is replayed", async () => {
    const { release, pass } = await heldPass("manual");
    editSource([5, 6, 7, 8]); // queued under Manual
    st().setRecalcMode("off");
    release();
    await pass;
    expect(st().staleDatasets).toEqual([]);
  });

  it("a row exclusion made while that sheet's own correction runs is replayed", async () => {
    useApp.setState({ datasets: [SRC] });
    const l = await createSignalWorksheetFromApp("src", recipe("src") as never);
    if (!l) throw new Error("setup");
    useApp.setState((x) => ({
      datasets: x.datasets.map((d) => (d.id === "src" ? { ...d, raw: d.data, corrections: { signalChannels: [0] } } : d)),
      staleDatasets: ["src"],
    }));
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const started = new Promise<void>((r) => { entered = r; });
    vi.mocked(applyCorrections).mockImplementationOnce(async ({ dataset }) => {
      entered(); await gate; return structuredClone(dataset);
    });
    const pass = st().recalcNow();
    await started;
    st().toggleRowExcluded("src", 1);
    release();
    await pass;
    expect(st().staleDatasets).toEqual([l]); // src settled; its linked sheet saw the exclusion
  });

  it("keeps the redo stack (the replay records no history)", async () => {
    const { l, release, pass } = await heldPass("manual");
    const redo = [{ label: "x", datasets: [SRC] }] as never;
    useApp.setState({ future: redo });
    editSource([5, 6, 7, 8]);
    release();
    await pass;
    expect(st().staleDatasets).toContain(l);
    expect(st().future).toBe(redo);
  });

  it("the pass's own correction writes still never re-mark (no self-feeding)", async () => {
    useApp.setState({ datasets: [SRC, { id: "bgd", name: "Bg", data: data([1, 1, 1, 1]) }], recalcMode: "manual" });
    const corr = { signalChannels: [0], smoothEnabled: true, smoothMethod: "moving", smoothWindow: 2 };
    useApp.setState((s) => ({
      datasets: s.datasets.map((d) => (d.id === "src" ? { ...d, raw: d.data, corrections: corr } : d)),
      staleDatasets: ["src"],
    }));
    await st().recalcNow();
    expect(st().staleDatasets).toEqual([]);
  });
});

// Manual mode: the user's apply takes over from the pass's own. The dataset must not stay out of date after it succeeds.
describe("a corrections apply that takes over from a recalc pass", () => {
  const CORR = { signalChannels: [0], smoothEnabled: true, smoothMethod: "moving", smoothWindow: 2 };
  const NEWER = { ...CORR, smoothWindow: 3 };

  /** `src` (corrected) and its linked sheet L, both stale. Each corrections request is held until released. */
  async function held() {
    useApp.setState({ datasets: [SRC], recalcMode: "manual" });
    const l = await createSignalWorksheetFromApp("src", recipe("src") as never);
    if (!l) throw new Error("setup");
    useApp.setState((x) => ({
      datasets: x.datasets.map((d) => (d.id === "src" ? { ...d, raw: d.data, corrections: CORR } : d)),
      staleDatasets: ["src", l],
    }));
    const requests: ((fail?: boolean) => void)[] = [];
    let arrived!: () => void;
    const nextRequest = () => new Promise<void>((r) => { arrived = r; });
    vi.mocked(applyCorrections).mockImplementation(({ dataset }) => new Promise((resolve, reject) => {
      requests.push((fail) => (fail ? reject(new Error("boom")) : resolve(structuredClone(dataset))));
      arrived();
    }));
    return { l, requests, nextRequest };
  }

  async function passThenUser() {
    const h = await held();
    let sent = h.nextRequest();
    const pass = st().recalcNow();
    await sent;
    sent = h.nextRequest();
    const user = st().applyCorrections("src", NEWER);
    await sent;
    return { ...h, pass, user };
  }

  it("the newer apply finishing first clears the mark and leaves the dependant stale", async () => {
    const { l, requests, pass, user } = await passThenUser();
    requests[1]!();
    expect(await user).toBe(true);
    requests[0]!();
    await pass;
    expect(st().staleDatasets).toEqual([l]);
  });

  it("the pass's superseded request answering first: the mark goes when the newer apply succeeds", async () => {
    const { l, requests, pass, user } = await passThenUser();
    requests[0]!();
    await pass;
    expect(st().staleDatasets).toContain("src"); // not settled yet
    requests[1]!();
    await user;
    expect(st().staleDatasets).toEqual([l]);
  });

  it("an apply already in flight, which the pass yields to, clears the mark too", async () => {
    const { l, requests, nextRequest } = await held();
    const sent = nextRequest();
    const user = st().applyCorrections("src", NEWER);
    await sent;
    await st().recalcNow();
    requests[0]!();
    await user;
    expect(st().staleDatasets).toEqual([l]);
  });

  it("a newer apply that fails keeps both marks", async () => {
    const { l, requests, pass, user } = await passThenUser();
    requests[1]!(true);
    expect(await user).toBe(false);
    requests[0]!();
    await pass;
    expect([...st().staleDatasets].sort()).toEqual([l, "src"].sort());
  });

  it("stays stale when its background is itself out of date", async () => {
    useApp.setState({
      datasets: [{ ...SRC, raw: SRC.data, corrections: CORR }, { id: "bgd", name: "Bg", data: data([1, 1, 1, 1]) }],
      staleDatasets: ["src", "bgd"],
    });
    expect(await st().applyCorrections("src", NEWER, { datasetId: "bgd", interp: "linear" })).toBe(true);
    expect(st().staleDatasets).toContain("src");
  });
});
