// Plan item 61, W56: a saved fit's own recalculation mode through the real recalc engine. Automatic refits it when its data change (even
// when the project is on When asked), When asked marks it out of date and leaves numbers AND curve as they were until it is asked,
// Never freezes it (never marked, never refitted, not even by "Recalculate now"); no mode follows the project, as every older file did.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset, FitSpec } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/api")>()), fitModel: vi.fn() }));
import { fitModel } from "../lib/api";
import { SINGLE_X } from "../test/overlayBinding";
import { setFitRecalc } from "./fitRecalcSet";

const data = (v: number) => ({ time: [1, 2, 3], values: [[v], [2 * v], [3 * v]], labels: ["I"], units: [""], metadata: {} });
const spec = (recalc?: FitSpec["recalc"]): FitSpec => ({ model: "Linear", params: [2, 0], ...(recalc ? { recalc } : {}) });
const ds = (recalc?: FitSpec["recalc"]): Dataset => ({ id: "a", name: "A", data: data(1), fitSpec: spec(recalc) });
const st = () => useApp.getState();
const edit = (v: number): void => { useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: data(v) })) })); st().touchDataset("a"); };

// The pass is two lazy chunks: load them once so the fake-timer tests below only wait on timers.
beforeAll(async () => { await Promise.all([import("./recalcDatasets"), import("./recalcFits"), import("../lib/fitselection"), import("../lib/fitRecompute")]); });
beforeEach(() => {
  vi.mocked(fitModel).mockReset();
  vi.mocked(fitModel).mockResolvedValue({ params: [9, 9], R2: 1, yFit: [1, 2, 3] });
  useApp.setState({ datasets: [], activeId: "a", recalcMode: "manual", staleDatasets: [], staleFits: [], fitOverlay: { datasetId: "a", binding: SINGLE_X, y: [2, 4, 6] }, xKey: null, yKeys: null, seriesOrder: null, history: [], future: [], macroRecording: false, macroSteps: [] });
});
afterEach(() => vi.useRealTimers());

describe("per-fit recalculation mode", () => {
  it("When asked: the edit marks the fit out of date, numbers and curve both stay the old ones, nothing is refitted until asked", async () => {
    vi.useFakeTimers();
    useApp.setState({ recalcMode: "auto", datasets: [ds("manual")] });
    edit(5);
    await vi.advanceTimersByTimeAsync(1000);
    expect(st().staleFits).toEqual(["a"]);
    expect(fitModel).not.toHaveBeenCalled();
    expect(st().datasets[0].fitSpec?.params).toEqual([2, 0]); // old numbers
    expect(st().fitOverlay?.y).toEqual([2, 4, 6]); // old curve: the pair is never split
    vi.useRealTimers();
    await st().recalcNow(); // "Recalculate now" is asking
    await vi.waitFor(() => expect(useApp.getState().datasets[0].fitSpec?.params).toEqual([9, 9]));
    expect(fitModel).toHaveBeenCalledTimes(1);
    expect(st().datasets[0].fitSpec?.params).toEqual([9, 9]);
    expect(st().datasets[0].fitSpec?.recalc).toBe("manual"); // the refit keeps the fit's own mode
    expect(st().staleFits).toEqual([]);
  });

  it("Automatic: refits after the debounce even when the project is on When asked", async () => {
    vi.useFakeTimers();
    useApp.setState({ recalcMode: "manual", datasets: [ds("auto")] });
    edit(5);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fitModel).toHaveBeenCalledTimes(1);
    expect(st().datasets[0].fitSpec?.params).toEqual([9, 9]);
    expect(st().staleFits).toEqual([]);
  });

  it("Never: not marked, not refitted by an edit or by Recalculate now, even when the project is Automatic", async () => {
    vi.useFakeTimers();
    useApp.setState({ recalcMode: "auto", datasets: [ds("off")] });
    edit(5);
    await vi.advanceTimersByTimeAsync(1000);
    await st().recalcNow({ everything: true });
    expect(st().staleFits).toEqual([]);
    expect(fitModel).not.toHaveBeenCalled();
    expect(st().datasets[0].fitSpec?.params).toEqual([2, 0]);
  });

  it("no mode follows the project, exactly as before: Automatic refits, When asked marks", async () => {
    vi.useFakeTimers();
    useApp.setState({ recalcMode: "auto", datasets: [ds()] });
    edit(5);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fitModel).toHaveBeenCalledTimes(1);
    useApp.setState({ recalcMode: "manual", staleFits: [] });
    vi.mocked(fitModel).mockClear();
    edit(6);
    await vi.advanceTimersByTimeAsync(1000);
    expect(st().staleFits).toEqual(["a"]);
    expect(fitModel).not.toHaveBeenCalled();
  });

  it("setting the mode is one undo step; Never clears an existing out-of-date mark; Automatic refits a stale fit now", async () => {
    useApp.setState({ datasets: [ds()], staleFits: ["a"] });
    setFitRecalc("a", "off");
    expect(st().datasets[0].fitSpec?.recalc).toBe("off");
    expect(st().staleFits).toEqual([]);
    expect(st().history.length).toBe(1);
    st().undo();
    expect(st().datasets[0].fitSpec?.recalc).toBeUndefined();
    useApp.setState({ staleFits: ["a"], history: [] });
    setFitRecalc("a", "auto");
    await vi.waitFor(() => expect(st().datasets[0].fitSpec?.params).toEqual([9, 9]));
  });

  it("a request made by the engine itself during a pass never counts as asking: a When asked fit stays as it is", async () => {
    useApp.setState({ recalcMode: "auto", datasets: [ds("manual"), { ...ds("auto"), id: "b" }], staleFits: ["a", "b"] });
    const pass = st().recalcNow({ auto: true });
    void st().recalcNow({ auto: true }); // mid-pass, as a fit() column's refresh asks
    await pass;
    await vi.waitFor(() => expect(st().staleFits).toEqual(["a"]));
    await new Promise((r) => setTimeout(r, 30));
    expect(st().datasets[0].fitSpec?.params).toEqual([2, 0]);
    expect(st().datasets[1].fitSpec?.params).toEqual([9, 9]);
  });

  it("Automatic on a sheet that itself waits for Recalculate: the fit waits with it and is refitted after the sheet", async () => {
    vi.useFakeTimers();
    useApp.setState({ recalcMode: "manual", datasets: [ds("auto")], staleDatasets: ["a"], staleFits: ["a"] });
    await st().recalcNow({ auto: true });
    expect(fitModel).not.toHaveBeenCalled(); // a refit of the old sheet would read Current beside a sheet that is out of date
    expect(st().staleFits).toEqual(["a"]);
  });

  it("a fit that leaves Never counts as out of date: nothing watched its data meanwhile", async () => {
    useApp.setState({ datasets: [ds("off")] });
    edit(5);
    expect(st().staleFits).toEqual([]);
    setFitRecalc("a", "manual");
    expect(st().staleFits).toEqual(["a"]);
    expect(fitModel).not.toHaveBeenCalled();
    setFitRecalc("a", "off");
    setFitRecalc("a", "auto");
    await vi.waitFor(() => expect(st().datasets[0].fitSpec?.params).toEqual([9, 9]));
  });

  it("the mode is saved and reopened; a file without it reads as no mode", () => {
    useApp.setState({ datasets: [ds("off")] });
    const text = serializeWorkspace({ datasets: st().datasets });
    expect(parseWorkspace(text, { width: 5000, height: 5000 }).datasets[0].fitSpec?.recalc).toBe("off");
    const doc = JSON.parse(text) as { datasets: { fitSpec: Record<string, unknown> }[] };
    delete doc.datasets[0].fitSpec.recalc;
    expect(parseWorkspace(JSON.stringify(doc), { width: 5000, height: 5000 }).datasets[0].fitSpec?.recalc).toBeUndefined();
    doc.datasets[0].fitSpec.recalc = "weekly";
    expect(parseWorkspace(JSON.stringify(doc), { width: 5000, height: 5000 }).datasets[0].fitSpec?.recalc).toBeUndefined();
  });
});
