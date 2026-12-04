// The missing-value code at every route that brings NEW numbers into a dataset, in a fresh store with no worksheet
// mounted (W22): the gate (store/missingGate.ts) applies the codes in the same state update, so no listener, no plot and
// no automatic fit ever holds the code's number in a cell. Each route also has its Undo.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "zustand";

import { CELL_MASK_KEY } from "../lib/cellMask";
import type { DataStruct, Dataset, FitSpec } from "../lib/types";
import { workspaceCodec } from "../lib/workspaceCodecLazy";
import { withMissingCodes } from "./missingGate";
import { applyReimportMerge, type ReimportMerge } from "./reimport";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/api")>()), fitModel: vi.fn() }));
import { fitModel } from "../lib/api";

const CODE = -9999;
const data = (ys: number[]): DataStruct => ({ time: ys.map((_, i) => i + 1), values: ys.map((y) => [y]), labels: ["Signal"], units: [""], metadata: {} });
const fitSpec: FitSpec = { model: "Linear", params: [1, 0], xKey: -1, yKey: 0, recalc: "auto" } as FitSpec;
const sheet = (ys: number[], extra: Partial<Dataset> = {}): Dataset => ({ id: "a", name: "a.csv", data: data(ys), columnProps: { 0: { missing: [CODE] } }, ...extra });
const st = () => useApp.getState();
const cell = (d: Dataset, r: number) => d.data.values[r][0];
const hidden = (d: Dataset) => (d.data.metadata?.[CELL_MASK_KEY] as Record<string, unknown[]> | undefined)?.["0"];

/** Every `datasets` state any listener is handed: none may hold the code in a cell. */
let seenStates: Dataset[][] = [];
const sawCode = () => seenStates.some((ds) => ds.some((d) => d.data.values.some((r) => r[0] === CODE) || d.raw?.values.some((r) => r[0] === CODE)));

beforeEach(async () => {
  await workspaceCodec(); // what Open, Open Recent and the autosave restore wait for
  vi.mocked(fitModel).mockReset();
  vi.mocked(fitModel).mockResolvedValue({ params: [7, 7], R2: 1, yFit: [1, 2, 3] });
  useApp.setState({ datasets: [], activeId: "a", history: [], future: [], status: "", recalcMode: "manual", staleDatasets: [], staleFits: [] });
  seenStates = [];
  useApp.subscribe((s, prev) => {
    if (s.datasets !== prev.datasets) seenStates.push(s.datasets);
  });
});

describe("the gate itself", () => {
  it("hands the FIRST listener the swept state, through set and through setState alike, and leaves a sheet without a code alone", () => {
    const store = create<{ datasets: Dataset[] }>()(withMissingCodes((set) => ({ datasets: [], put: (d: Dataset[]) => set({ datasets: d }) }) as { datasets: Dataset[] }));
    const firsts: number[] = [];
    store.subscribe((s) => firsts.push(s.datasets[0].data.values[0][0]));
    store.setState({ datasets: [sheet([CODE, 2])] });
    store.setState((s) => ({ datasets: [{ ...s.datasets[0], data: data([CODE, 3]) }] }));
    expect(firsts).toHaveLength(2);
    expect(firsts.every(Number.isNaN)).toBe(true);
    const plain: Dataset = { id: "p", name: "p", data: data([CODE, 1]) }; // no `missing`: untouched
    const before = [plain];
    store.setState({ datasets: before });
    expect(store.getState().datasets).toBe(before);
  });
});

describe("a project with codes is never in the store with a code in a cell", () => {
  it("Open: the codec waits for the sweep, and loadWorkspace stores the codes as missing", async () => {
    const { parseWorkspace, serializeWorkspace } = await workspaceCodec();
    const text = serializeWorkspace({ ...st(), datasets: [sheet([1, CODE, 3], { raw: data([1, CODE, 3]) })] } as Parameters<typeof serializeWorkspace>[0]);
    seenStates = [];
    st().loadWorkspace(parseWorkspace(text));
    const d = st().datasets[0];
    expect(cell(d, 1)).toBeNaN();
    expect(d.raw?.values[1][0]).toBeNaN(); // the pre-corrections numbers too
    expect(hidden(d)?.[1]).toBe(CODE);
    expect(sawCode()).toBe(false);
  });

  it("re-import (same shape): the fresh numbers meet the code in the commit, and Undo restores the old sheet", () => {
    useApp.setState({ datasets: [sheet([1, 2, 3])] });
    const ds = st().datasets[0];
    const fresh = data([5, CODE, 7, CODE]);
    const merge: ReimportMerge = { newData: fresh, freshRaw: fresh, shapeChanged: false, columnsChanged: false, viewReset: null, reshape: null, follow: null, notesDropped: 0 };
    applyReimportMerge(useApp.setState as never, st, ds, merge);
    const d = st().datasets[0];
    expect(d.data.values.map((r) => (Number.isNaN(r[0]) ? null : r[0]))).toEqual([5, null, 7, null]);
    expect(hidden(d)?.[1]).toBe(CODE);
    expect(sawCode()).toBe(false);
    st().undo();
    expect(st().datasets[0].data.values.map((r) => r[0])).toEqual([1, 2, 3]);
    expect(sawCode()).toBe(false);
  });

  it("append rows: rows added and a -9999 typed into them are missing; Undo takes both back", () => {
    useApp.setState({ datasets: [sheet([1, 2])] });
    st().insertRows("a", 2, 2);
    st().setCellBlock("a", [{ row: 2, col: 0, value: CODE }, { row: 3, col: 0, value: 9 }], "paste");
    return vi.waitFor(() => {
      const d = st().datasets[0];
      expect(d.data.values.map((r) => (Number.isNaN(r[0]) ? null : r[0]))).toEqual([1, 2, null, 9]);
      expect(hidden(d)?.[2]).toBe(CODE);
      expect(sawCode()).toBe(false);
      st().undo();
      st().undo();
      expect(st().datasets[0].data.values.map((r) => r[0])).toEqual([1, 2]);
    });
  });

  it("replace data written straight through useApp.setState is gated too, and a correction never shifts a code", () => {
    useApp.setState({ datasets: [sheet([1, 2])] });
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: data([CODE, 4, 6]), raw: data([CODE, 4, 6]) })) }));
    const d = st().datasets[0];
    expect(cell(d, 0)).toBeNaN();
    expect(d.raw?.values[0][0]).toBeNaN(); // a correction that starts from raw cannot turn -9999 into -10004
    expect(sawCode()).toBe(false);
  });

  it("an automatic fit that recalculates never sees the code, not once", async () => {
    vi.useFakeTimers();
    try {
      useApp.setState({ recalcMode: "auto", datasets: [sheet([1, 2, 3, 4], { fitSpec })], xKey: null, yKeys: null });
      await Promise.all([import("./recalcDatasets"), import("./recalcFits"), import("../lib/fitselection"), import("../lib/fitRecompute")]);
      st().setCellBlock("a", [{ row: 1, col: 0, value: CODE }], "paste");
      await vi.advanceTimersByTimeAsync(1500);
      vi.useRealTimers();
      await vi.waitFor(() => expect(st().datasets[0].fitSpec?.params).toEqual([7, 7])); // the refit landed
      const sent = vi.mocked(fitModel).mock.calls.map(([req]) => (req as { y: number[] }).y);
      expect(sent.length).toBeGreaterThanOrEqual(1);
      expect(sent.flat().filter((v) => v === CODE)).toHaveLength(0); // the count of fit calls that held the code
      expect(sent.every((y) => y.length === 3)).toBe(true); // the code row is left out of the pairs
    } finally {
      vi.useRealTimers();
    }
  });
});
