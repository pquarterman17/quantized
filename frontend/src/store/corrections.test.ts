// SILENT_STATE_CORRUPTION_PLAN task #6: `applyCorrections`/`resetCorrections`
// deleting the measurement column. The plan's Completed table used to record
// "corrections.ts audited and cleared" -- that reasoning ("raw is `ds.raw ??
// ds.data`, so the strip is balanced") holds only at the INSTANT of one
// apply. `addFormula`/`removeFormula` grow/shrink `Dataset.data`'s width and
// never touch `Dataset.raw`, so the two drift apart across the dataset's
// lifecycle -- and the next `applyCorrections` (or a Reset) fed the
// drifted-width `raw` into a STRIPPING recompute, deleting real base columns
// or inventing a phantom duplicate. Root cause: `store/reimport.ts` always
// wrote `raw` base-only; `corrections.ts` wrote base+computed. Fixed by
// defining `Dataset.raw` as ALWAYS base-only (captured via `baseColumns` at
// the capture site) and routing both paths through the non-stripping
// `recomputeFromBase` (lib/formulaInputs.ts) on that base table -- exactly
// what #245/#4 did for reimport/derivedWorksheets.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { applyCorrections as applyCorrectionsApi } from "../lib/api";
import type { CorrectionsRequest } from "../lib/api";
import { rowsChangedGuard } from "./corrections";
import { toast } from "./toasts";
import { peakTableFromFit } from "../lib/peakTableFit";
import type { CorrectionParams, DataStruct, Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { useApp } from "./useApp";

vi.mock("../lib/api", () => ({
  applyCorrections: vi.fn(),
  uploadFile: vi.fn(),
  fetchBookData: vi.fn(),
  importFile: vi.fn(),
  guessImportSettings: vi.fn(),
  parseImportText: vi.fn(),
  fitModel: vi.fn(),
}));
vi.mock("./toasts", () => ({ toast: vi.fn() }));

const base: DataStruct = {
  time: [1, 2, 3],
  values: [[10], [20], [30]],
  labels: ["m"],
  units: ["emu"],
  metadata: {},
};

// A stand-in backend: corrections preserve the column count and scale the
// values, which is all these tests need.
function fakeCorrections(req: CorrectionsRequest): Promise<DataStruct> {
  const d = req.dataset;
  return Promise.resolve({ ...d, values: d.values.map((row) => row.map((v) => v * 2)) });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(applyCorrectionsApi).mockImplementation(fakeCorrections);
  const ds: Dataset = { id: "d1", name: "sample", data: base };
  useApp.setState({
    datasets: [ds],
    activeId: "d1",
    selectedIds: [],
    history: [],
    future: [],
    status: "",
    recalcMode: "off",
    staleDatasets: [],
    staleFits: [],
    fitOverlay: null,
    peakOverlay: null,
    baselineOverlay: null,
    derivOverlay: null,
  });
});

describe("applyCorrections + computed columns (data loss)", () => {
  it("sends the dataset's explicit error roles to the correction contract", async () => {
    const errorRoles = [{ channel: 1, target: 0, axis: "y" as const, side: "both" as const }];
    const withSigma: DataStruct = {
      ...base,
      values: [[10, 1], [20, 1], [30, 1]],
      labels: ["m", "sigma"],
      units: ["emu", "emu"],
    };
    useApp.setState({ datasets: [{ id: "d1", name: "sample", data: withSigma, errorRoles }] });

    await useApp.getState().applyCorrections("d1", { yOff: 5 });

    expect(vi.mocked(applyCorrectionsApi).mock.calls[0][0].error_bindings).toEqual(errorRoles);
  });

  it("preserves categorical codes, levels, order, raw data, and their workspace round trip", async () => {
    const categorical: DataStruct = {
      time: [1, 2, 3],
      values: [[10, 0], [20, 1], [30, 0]],
      labels: ["m", "Phase"],
      units: ["emu", ""],
      metadata: { operator: "Ada" },
      cat_levels: { 1: ["alpha", "beta"] },
      level_order: { 1: [1, 0] },
    };
    vi.mocked(applyCorrectionsApi).mockImplementation(async (req: CorrectionsRequest) => ({
      ...req.dataset,
      values: req.dataset.values.map((row) => [row[0] - 5, row[1]]),
    }));
    useApp.setState({ datasets: [{ id: "d1", name: "mixed", data: categorical }] });

    expect(await useApp.getState().applyCorrections("d1", { yOff: 5 })).toBe(true);

    const after = useApp.getState().datasets[0];
    expect(after.data.values).toEqual([[5, 0], [15, 1], [25, 0]]);
    expect(after.data.cat_levels).toEqual({ 1: ["alpha", "beta"] });
    expect(after.data.level_order).toEqual({ 1: [1, 0] });
    expect(after.raw).toEqual(categorical);

    const reopened = parseWorkspace(serializeWorkspace({ datasets: [after] })).datasets[0];
    expect(reopened.data.cat_levels).toEqual({ 1: ["alpha", "beta"] });
    expect(reopened.data.level_order).toEqual({ 1: [1, 0] });
    expect(reopened.raw?.cat_levels).toEqual({ 1: ["alpha", "beta"] });
    expect(reopened.raw?.values).toEqual(categorical.values);
  });

  it("apply -> add column -> re-apply must not delete the measurement column", async () => {
    // 1. Smooth the raw scan. `raw` is captured base-only, width 1.
    await useApp.getState().applyCorrections("d1", { smooth: 3 } as CorrectionParams);
    expect(useApp.getState().datasets[0].data.labels).toEqual(["m"]);
    expect(useApp.getState().datasets[0].raw?.labels).toEqual(["m"]);

    // 2. Add a computed column. `data` grows to width 2; `raw` stays base-only.
    useApp.getState().addFormula("d1", "2m", "A*2");
    expect(useApp.getState().datasets[0].data.labels).toEqual(["m", "2m"]);
    expect(useApp.getState().datasets[0].raw?.labels).toEqual(["m"]);

    // 3. Tweak the correction again. Corrections replace, not accumulate
    //    (module doc): the base-only `raw` stays the PRISTINE original
    //    [10,20,30] throughout, so re-applying corrects fresh from it (the
    //    fake backend doubles -> [20,40,60]), and "2m" recomputes fresh from
    //    THAT corrected base -- not stripped off a too-narrow raw and lost.
    await useApp.getState().applyCorrections("d1", { smooth: 5 } as CorrectionParams);
    const after = useApp.getState().datasets[0];
    expect(after.data.labels).toEqual(["m", "2m"]);
    expect(after.data.values).toEqual([
      [20, 40],
      [40, 80],
      [60, 120],
    ]);
    expect(after.raw?.values).toEqual([[10], [20], [30]]); // still pristine
  });

  it("apply -> add column -> RESET corrections must not delete the measurement column", async () => {
    await useApp.getState().applyCorrections("d1", { smooth: 3 } as CorrectionParams);
    useApp.getState().addFormula("d1", "2m", "A*2");
    // "Reset corrections" is the user's undo button for a correction. It
    // installs `d.raw` (base-only) as `data` and recomputes the formula
    // fresh from it.
    useApp.getState().resetCorrections("d1");
    const after = useApp.getState().datasets[0];
    expect(after.data.labels).toEqual(["m", "2m"]);
    expect(after.data.values[0][0]).toBe(10);
    expect(after.data.values[0][1]).toBe(20); // 2m recomputed from the restored raw "m"
  });

  it("removeFormula then a re-apply must not invent a phantom duplicate column", async () => {
    // Start with two computed columns already applied, then correct.
    useApp.getState().addFormula("d1", "F1", "A*2");
    useApp.getState().addFormula("d1", "F2", "A*3");
    await useApp.getState().applyCorrections("d1", { smooth: 3 } as CorrectionParams);
    expect(useApp.getState().datasets[0].raw?.labels).toEqual(["m"]); // base-only, not "m,F1,F2"

    // Delete F2. `data` shrinks to 2 columns.
    useApp.getState().removeFormula("d1", 1);
    expect(useApp.getState().datasets[0].data.labels).toEqual(["m", "F1"]);

    // Re-apply: the base-only raw corrects just "m"; F1 recomputes fresh.
    await useApp.getState().applyCorrections("d1", { smooth: 5 } as CorrectionParams);
    expect(useApp.getState().datasets[0].data.labels).toEqual(["m", "F1"]);
  });

  it("a dataset with a formula BEFORE its first correction still captures a base-only raw", async () => {
    // The formula exists before corrections are ever applied -- ds.data is
    // already width 2 ("m","2m") at capture time. `raw` must still be
    // captured as base-only ("m"), not the current width-2 `ds.data`.
    useApp.setState({
      datasets: [
        {
          id: "d1",
          name: "sample",
          data: { ...base, labels: ["m", "2m"], units: ["emu", "emu"], values: [[10, 20], [20, 40], [30, 60]] },
          formulas: [{ name: "2m", expr: "A*2" }],
        },
      ],
    });

    await useApp.getState().applyCorrections("d1", { smooth: 3 } as CorrectionParams);

    const after = useApp.getState().datasets[0];
    expect(after.raw?.labels).toEqual(["m"]);
    expect(after.data.labels).toEqual(["m", "2m"]);
    expect(after.data.values).toEqual([
      [20, 40],
      [40, 80],
      [60, 120],
    ]);
  });
});

// SILENT_STATE_CORRUPTION_PLAN task #10. `store/derivedWorksheets.ts`
// deliberately overrides `.raw` to mean "a cache of the SOURCE's table", the
// one documented exception to the base-only rule this slice depends on. This
// module's own header asserts that case "never reaches this slice" -- but
// nothing enforced it: `Inspector.tsx` mounted CorrectionsCard for ANY active
// dataset, and `folderOps`/`executeSteps`/`useBaseline` all call
// `applyCorrections` too. Feeding a derived sheet's source-shaped `.raw` into
// this slice corrects the WRONG table and bypasses `recomputeDerivedSheet`.
describe("corrections refuse a derived worksheet (plan #10)", () => {
  // Source has its own computed column; the sheet has a different formula.
  // `.raw` is the SOURCE's table, so a correction here would rebuild the
  // sheet's `data` from the source's columns.
  function seedDerived(): void {
    const source: Dataset = {
      id: "src",
      name: "source",
      data: { ...base, values: [[10], [20], [30]], labels: ["A"] },
    };
    const sheet: Dataset = {
      id: "sheet",
      name: "derived",
      derivedFrom: { datasetId: "src", pipeline: "smooth=3" },
      formulas: [{ name: "F1", expr: "A*3" }],
      data: {
        ...base,
        values: [[10, 30], [20, 60], [30, 90]],
        labels: ["A", "F1"],
        units: ["emu", ""],
      },
      // The documented override: the SOURCE's table, not this sheet's base.
      raw: { ...base, values: [[10], [20], [30]], labels: ["A"] },
    };
    useApp.setState({ datasets: [source, sheet], activeId: "sheet" });
  }

  it("applyCorrections leaves a derived sheet untouched and says why", async () => {
    seedDerived();
    const before = useApp.getState().datasets[1].data;

    const ok = await useApp.getState().applyCorrections("sheet", { smooth: 3 } as CorrectionParams);

    expect(ok).toBe(false);
    expect(applyCorrectionsApi).not.toHaveBeenCalled();
    const after = useApp.getState().datasets[1];
    expect(after.data.labels).toEqual(before.labels);
    expect(after.data.values).toEqual(before.values);
    expect(after.corrections).toBeUndefined();
    expect(useApp.getState().status).toMatch(/derived worksheet/i);
  });

  it("resetCorrections leaves a derived sheet untouched and says why", () => {
    seedDerived();
    const before = useApp.getState().datasets[1].data;

    useApp.getState().resetCorrections("sheet");

    const after = useApp.getState().datasets[1];
    expect(after.data.labels).toEqual(before.labels);
    expect(after.data.values).toEqual(before.values);
    expect(useApp.getState().status).toMatch(/derived worksheet/i);
  });
});

describe("applyCorrections — the durable peak table (audit P2.1, review round 2)", () => {
  const fitted = () =>
    peakTableFromFit(
      {
        peaks: [
          { center: 20, fwhm: 0.2, height: 9, bg: 1, eta: null, area: 2, status: "fitted(global)", model: "Gaussian" },
        ],
        bgCoeffs: [1, 0],
        R2: 0.99,
        rmse: 0.1,
        nPeaks: 1,
        model: "Gaussian",
      },
      {
        datasetId: "d1",
        datasetName: "film",
        method: "simultaneous" as const,
        bgDegree: 1,
        linkMode: "None",
        constrain: false,
        wavelengthA: 1.5406,
      },
    );

  it("drops a fit measured from data the correction just re-derived", async () => {
    // The reviewer's measured case: an xOff keeps the ROW COUNT, so
    // `rowsChangedGuard` never fires — yet every 2-theta in the table is now
    // off by the offset the user applied.
    vi.mocked(applyCorrectionsApi).mockImplementation(async (req: CorrectionsRequest) => ({
      ...req.dataset,
      time: req.dataset.time.map((t) => t + 0.5),
    }));
    useApp.setState({
      datasets: [{ id: "d1", name: "film", data: base, peakTable: fitted() }],
      activeId: "d1",
    });

    const ok = await useApp.getState().applyCorrections("d1", { xOff: 0.5 } as CorrectionParams);

    expect(ok).toBe(true);
    const ds = useApp.getState().datasets[0];
    expect(ds.data.time).toEqual([1.5, 2.5, 3.5]);
    expect(ds.peakTable).toBeUndefined();
  });

  it("drops it on a row-count-changing correction too (the rowsChangedGuard path)", async () => {
    vi.mocked(applyCorrectionsApi).mockImplementation(async (req: CorrectionsRequest) => ({
      ...req.dataset,
      time: req.dataset.time.slice(1),
      values: req.dataset.values.slice(1),
    }));
    useApp.setState({
      datasets: [{ id: "d1", name: "film", data: base, peakTable: fitted(), excludedRows: [0] }],
      activeId: "d1",
    });

    await useApp.getState().applyCorrections("d1", { xMin: 2 } as CorrectionParams);

    const ds = useApp.getState().datasets[0];
    expect(ds.excludedRows).toBeUndefined();
    expect(ds.peakTable).toBeUndefined();
  });
});

describe("rowsChangedGuard — the SHARED contract its other callers consume", () => {
  // `applyCorrections` clears the peak table unconditionally, so its own tests
  // cannot see this field. The guard is also called by store/recalcDatasets.ts
  // and (through it) store/derivedWorksheets.ts's cross-dataset recompute,
  // which have no unconditional clear — the helper exists precisely so those
  // callers cannot drift from this one, so the contract is asserted here.
  // Compared by KEY, not by `toEqual`: the patch's values are all `undefined`,
  // and `toEqual` treats a missing key and an undefined one as the same — so a
  // value comparison here would pass with `peakTable` dropped entirely.
  it("names peakTable alongside excludedRows on a row-count change", () => {
    const patch = rowsChangedGuard(useApp.getState(), "d1", true, [0]).datasetPatch;
    expect(Object.keys(patch).sort()).toEqual(["excludedRows", "peakTable"]);
    expect(patch.peakTable).toBeUndefined();
    // And it really clears when spread onto a dataset.
    expect({ ...({ peakTable: { version: 1 } } as unknown as Dataset), ...patch }.peakTable).toBeUndefined();
  });

  it("patches nothing at all when the row count held", () => {
    expect(
      Object.keys(rowsChangedGuard(useApp.getState(), "d1", false, [0]).datasetPatch),
    ).toEqual([]);
  });
});

describe("applyCorrectionsToMany — a failed target is never reported as applied", () => {
  // Silent-failure audit (2026-10-01): each target's `applyCorrections`
  // returned `false` on a backend error or a refused derived worksheet, the
  // batch ignored it, counted the target anyway and OVERWROTE the per-target
  // "corrections failed" status with "applied … to N datasets".
  it("counts only the targets that applied and says which failed", async () => {
    vi.mocked(applyCorrectionsApi).mockImplementation((req: CorrectionsRequest) =>
      req.dataset.values[0][0] === 99 ? Promise.reject(new Error("backend down")) : fakeCorrections(req),
    );
    useApp.setState({
      datasets: [
        { id: "src", name: "source", data: base, raw: base, corrections: { yOff: 1 } },
        { id: "ok", name: "good", data: base },
        { id: "bad", name: "broken", data: { ...base, values: [[99], [99], [99]] } },
      ],
    });

    const applied = await useApp.getState().applyCorrectionsToMany("src", ["ok", "bad"]);

    expect(applied).toBe(1);
    const status = useApp.getState().status;
    expect(status).toContain("1 of 2");
    expect(status).toContain("broken");
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("broken"), "danger");
  });

  it("does not count a refused derived worksheet as applied", async () => {
    useApp.setState({
      datasets: [
        { id: "src", name: "source", data: base, raw: base, corrections: { yOff: 1 } },
        { id: "der", name: "derived", data: base, derivedFrom: { datasetId: "src", pipeline: "p" } },
      ],
    });

    const applied = await useApp.getState().applyCorrectionsToMany("src", ["der"]);

    expect(applied).toBe(0);
    expect(useApp.getState().status).toContain("0 of 1");
  });
});

describe("applyCorrections: a result computed from stale inputs is not written", () => {
  const params = { y_off: 1 } as unknown as CorrectionParams;
  function held() {
    const lands: (() => void)[] = [];
    vi.mocked(applyCorrectionsApi).mockImplementation(
      (req) => new Promise((r) => lands.push(() => void fakeCorrections(req).then(r))),
    );
    return lands;
  }
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const current = () => useApp.getState().datasets[0];

  it("keeps a cell edit made during the request and says why", async () => {
    const lands = held();
    const done = useApp.getState().applyCorrections("d1", params);
    await vi.waitUntil(() => lands.length === 1);
    const edited = { ...base, values: [[99], [20], [30]] };
    useApp.setState({ datasets: [{ ...current(), data: edited }] });
    lands[0]();
    expect(await done).toBe(false);
    expect(current().data).toBe(edited);
    expect(current().corrections).toBeUndefined();
    expect(useApp.getState().history).toHaveLength(0);
    expect(useApp.getState().status).toMatch(/not applied.*changed/);
  });

  it("the newer of two applies wins even when the older answers first", async () => {
    const lands = held();
    const first = useApp.getState().applyCorrections("d1", params);
    await vi.waitUntil(() => lands.length === 1);
    const newer = { y_off: 2 } as unknown as CorrectionParams;
    const second = useApp.getState().applyCorrections("d1", newer);
    await vi.waitUntil(() => lands.length === 2);
    lands[0]();
    await settle();
    lands[1]();
    expect(await first).toBeNull(); // superseded, not failed
    expect(await second).toBe(true);
    expect(current().corrections).toBe(newer);
  });

  it("a recalculation of the recorded params does not supersede a pending change", async () => {
    await useApp.getState().applyCorrections("d1", params);
    const lands = held();
    const newer = { y_off: 2 } as unknown as CorrectionParams;
    const user = useApp.getState().applyCorrections("d1", newer);
    await vi.waitUntil(() => lands.length === 1);
    expect(await useApp.getState().applyCorrections("d1", current().corrections!)).toBeNull();
    lands[0]();
    expect(await user).toBe(true);
    expect(current().corrections).toBe(newer);
  });

  it("a recalculation superseded by a user apply is not reported as refused", async () => {
    await useApp.getState().applyCorrections("d1", params);
    useApp.setState({ recalcMode: "manual", staleDatasets: ["d1"], status: "" });
    const lands = held();
    const pass = useApp.getState().recalcNow();
    await vi.waitUntil(() => lands.length === 1);
    const newer = { y_off: 2 } as unknown as CorrectionParams;
    const user = useApp.getState().applyCorrections("d1", newer);
    await vi.waitUntil(() => lands.length === 2);
    lands[0]();
    await pass;
    lands[1]();
    expect(await user).toBe(true);
    expect(useApp.getState().status).not.toMatch(/refused|recalculated 0/);
    expect(vi.mocked(toast)).not.toHaveBeenCalled();
    expect(current().corrections).toBe(newer);
  });
});
