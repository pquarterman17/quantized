// SC2: fixed-size SPC subgroups follow the worksheet rows through blanks, exclusions, filters and a row range.
// Every case goes through the shared input contract (analysisInputs), as Run does. The fixture is also checked
// against an independent calculation by tests/test_spc_subgroup_membership.py.
import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/spc_subgroups.json";
import { ROW_POLICY, resolveAnalysisInputs } from "./analysisInputs";
import { spcFigureSpec } from "./spcFigureSpec";
import { testRowsOf } from "./spcSubgroupRows";
import { fixedSubgroups, numberRanges, pointRowTrace, subgroupNotes, type SubgroupTrace } from "./spcSubgroups";
import { statisticalTestAnalysisResult, statisticalTestRecipe } from "./statisticalTestAnalysisResult";
import { buildTestRequest, DEFAULT_PARAMS, DEFAULT_SELECTION, type TestSelection } from "./statsTests";
import { describeResult } from "./statsTestsResults";
import { DEFAULT_SPC, restoreSpc, settledSpc, spcForSave, spcSettings, type SpcParams } from "./statsTestsSpc";
import type { Dataset } from "./types";

type Range = { from: number; to: number };
const sheet = (values: (number | null)[], more: Partial<Dataset> = {}, extra: number[][] = []): Dataset => ({
  id: "d", name: "d",
  data: {
    time: values.map((_, i) => i + 1), values: values.map((v, i) => [v ?? NaN, ...extra.map((c) => c[i])]),
    labels: ["m", ...extra.map((_, i) => `g${i}`)], units: ["", ...extra.map(() => "")], metadata: {},
  },
  ...more,
});
const build = (ds: Dataset, spc: Partial<SpcParams>, opts: { range?: Range; picked?: number[]; id?: "control-chart" | "capability"; sel?: Partial<TestSelection> } = {}) => {
  const i = resolveAnalysisInputs({
    datasets: [ds], activeId: "d", noX: true, yKeys: [0], policy: ROW_POLICY.analysisSubset, curveRows: null, rowRange: opts.range ?? null, rowIds: opts.picked ?? null,
  });
  if (!i.ok) throw new Error(i.reason);
  return buildTestRequest(opts.id ?? "control-chart", i.data, { ...DEFAULT_SELECTION, x: 0, ...opts.sel },
    { ...DEFAULT_PARAMS, spc: { ...DEFAULT_SPC, chart: "xbar-r", subgroupSize: 3, ...spc } }, testRowsOf(i));
};
type Built = ReturnType<typeof build>;
const groups = (b: Built) => {
  if (!b.ok) throw new Error(b.error);
  return (b.request.body as { subgroups: (number | null)[][] }).subgroups;
};
const trace = (b: Built): SubgroupTrace | undefined => (b.ok ? b.trace : undefined);
const means = (b: Built) => groups(b).map((g) => { const u = g.filter((v): v is number => v !== null); return u.reduce((a, c) => a + c, 0) / u.length; });

describe("three batches of three keep their members", () => {
  const holed = [10, 99, 12, 20, 99, 22, 30, 99, 32];
  it("with a missing value in each", () => expect(means(build(sheet([10, null, 12, 20, null, 22, 30, null, 32]), {}))).toEqual([11, 21, 31]));
  it("with an excluded row in each", () => expect(means(build(sheet(holed, { excludedRows: [1, 4, 7] }), {}))).toEqual([11, 21, 31]));
  it("with a filtered row in each", () =>
    expect(means(build(sheet(holed, { filter: [{ col: 0, kind: "range", max: 50 }] } as unknown as Partial<Dataset>), {}))).toEqual([11, 21, 31]));
  it("with only some rows selected", () => expect(means(build(sheet(holed), {}, { picked: [0, 2, 3, 5, 6, 8] }))).toEqual([11, 21, 31]));
  it("with the batches named in a column", () =>
    expect(means(build(sheet([10, null, 12, 20, null, 22, 30, null, 32], {}, [[1, 1, 1, 2, 2, 2, 3, 3, 3]]), { subgroupMode: "column" }, { sel: { byCol: 1 } }))).toEqual([11, 21, 31]));
  it("the older grouping, chosen on purpose, still closes the gaps up", () => {
    const b = build(sheet([10, null, 12, 20, null, 22, 30, null, 32]), { subgroupRows: "usable" });
    expect(groups(b)).toEqual([[10, 12, 20], [22, 30, 32]]);
    expect(trace(b)).toMatchObject({ rule: "usable", groups: [{ id: 1, rows: "1, 3-4", n: 3 }, { id: 2, rows: "6-7, 9", n: 3 }] });
  });
});

describe("the shared fixture", () => {
  const ds = sheet(fixture.values, { excludedRows: fixture.excluded_rows.map((r) => r - 1) });
  const b = build(ds, {}, { range: { from: fixture.range[0] - 1, to: fixture.range[1] - 1 } });
  it("gives the groups, their rows and counts, anchored at the row range", () => {
    expect(groups(b)).toEqual(fixture.groups);
    expect(trace(b)).toEqual({
      rule: "worksheet", size: 3, firstRow: 3, short: fixture.short, empty: fixture.empty,
      groups: fixture.rows.map((rows, i) => ({ id: i + 1, rows, n: fixture.n[i] })),
    });
  });
  it("sends the baseline by the user's own subgroup numbers", () => {
    const base = build(ds, { baseline: { mode: "rows", from: 1, to: 4, frozen: null } }, { range: { from: 2, to: 19 } });
    expect(base.ok && base.request.body).toMatchObject({ baseline: [0, 4], subgroups: fixture.groups });
  });
});

describe("full data is unchanged", () => {
  it("sends the same groups under both rules and has nothing to report", () => {
    const ds = sheet([1, 2, 3, 4, 5, 6]);
    expect(groups(build(ds, {}))).toEqual([[1, 2, 3], [4, 5, 6]]);
    expect(groups(build(ds, { subgroupRows: "usable" }))).toEqual([[1, 2, 3], [4, 5, 6]]);
    expect(trace(build(ds, {}))).toBeUndefined();
    expect(trace(build(ds, { subgroupRows: "usable" }))).toBeUndefined();
  });
  it("blank rows after the data are empty subgroups, not a refusal", () => {
    const b = build(sheet([1, 2, 3, 4, 5, 6, null, null]), {});
    expect(trace(b)).toMatchObject({ short: [], empty: [3] });
  });
});

describe("refusals", () => {
  it("a last subgroup that is cut short by the sheet is refused, never trimmed", () => {
    expect(build(sheet([1, 2, 3, 4, 5, 6, 7, 8]), {})).toEqual({ ok: false, error: expect.stringMatching(/Rows 1-8 do not divide into subgroups of 3: subgroup 3 would have only 2 rows.*nothing is trimmed/) });
    expect(build(sheet([1, 2, 3, 4]), { subgroupSize: 1 })).toEqual({ ok: false, error: expect.stringMatching(/at least 2/) });
  });
  const cap = { useSubgroups: true, usl: 50 } as const;
  it("capability names the short subgroups and the ways out; a wholly empty one is only left off", () => {
    const b = build(sheet([10, null, 12, 20, 21, 22, 30, null, 32]), cap, { id: "capability" });
    expect(b).toEqual({ ok: false, error: expect.stringMatching(/subgroups 1, 3 have fewer than 3 values.*exclude those whole subgroups.*moving range/) });
    const e = build(sheet([10, 11, 12, null, null, null, 30, 31, 32]), cap, { id: "capability" });
    expect(e.ok && e.request.body).toMatchObject({ values: [10, 11, 12, 30, 31, 32], subgroups: [[10, 11, 12], [30, 31, 32]] });
    expect(trace(e)?.empty).toEqual([2]);
  });
  it("capability by a subgroup column names them by their level", () => {
    const b = build(sheet([10, 11, 12, 20, null, 22], {}, [[1, 1, 1, 7, 7, 7]]), { ...cap, subgroupMode: "column" }, { id: "capability", sel: { byCol: 1 } });
    expect(b).toEqual({ ok: false, error: expect.stringMatching(/subgroup 7 has fewer than 3 values/) });
  });
});

describe("a named subgroup with no usable value", () => {
  it("is reported by name", () => {
    const b = build(sheet([10, 11, null, null, 20, 21], {}, [[1, 1, 5, 5, 9, 9]]), { subgroupMode: "column" }, { sel: { byCol: 1 } });
    expect(groups(b)).toEqual([[10, 11], [20, 21]]);
    expect(subgroupNotes(trace(b)!)).toEqual(["No usable value in subgroup 5: left off."]);
  });
});

describe("settings saved before the rule was recorded", () => {
  const { subgroupRows: _rule, ...old } = DEFAULT_SPC;
  void _rule;
  const legacy = restoreSpc({ ...old, chart: "xbar-r", subgroupSize: 3 })!;
  const run = (v: (number | null)[]) => build(sheet(v), { ...legacy, subgroupRows: legacy.subgroupRows });
  it("run by worksheet rows and say so where the gaps move the subgroups", () => {
    expect(legacy.subgroupRows).toBeUndefined();
    const b = run([10, null, 12, 20, null, 22, 30, null, 32]);
    expect(means(b)).toEqual([11, 21, 31]);
    expect(subgroupNotes(trace(b)!).join(" ")).toMatch(/grouping changed since this setup was saved/);
  });
  it("say so too when the worksheet rows no longer divide (9 of 10 rows usable: it ran before)", () => {
    const ten = [1, null, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(run(ten)).toEqual({ ok: false, error: expect.stringMatching(/Rows 1-10 do not divide.*grouping changed since this setup was saved/) });
    expect(build(sheet(ten), {})).toEqual({ ok: false, error: expect.not.stringMatching(/grouping changed/) });
  });
  it("say nothing where both rules agree", () => {
    expect(trace(run([1, 2, 3, 4, 5, 6]))).toBeUndefined();
    expect(trace(run([1, 2, 3, null, null, null, 4, 5, 6]))?.regrouped).toBeUndefined();
  });
  it("are remembered with the rule stated once a run cut fixed-size subgroups, not before", () => {
    expect(settledSpc("control-chart", legacy).subgroupRows).toBe("worksheet");
    expect(settledSpc("anderson", { ...legacy, chart: "imr" }).subgroupRows).toBeUndefined();
    expect(settledSpc("control-chart", { ...legacy, chart: "imr" }).subgroupRows).toBeUndefined();
    expect(settledSpc("control-chart", { ...legacy, subgroupMode: "column" }).subgroupRows).toBeUndefined();
  });
  it("show the rule of new settings, and leave old ones as they read", () => {
    const line = (p: SpcParams) => spcSettings("control-chart", { ...DEFAULT_PARAMS, spc: p }).find(([k]) => k === "Subgroups")![1];
    expect(line(legacy)).toBe("fixed size 3");
    expect(line({ ...legacy, subgroupRows: "worksheet" })).toBe("fixed size 3, by worksheet rows");
    expect(line({ ...legacy, subgroupRows: "usable" })).toBe("fixed size 3, consecutive usable rows");
  });
  it("an unknown rule is refused", () => expect(restoreSpc({ ...DEFAULT_SPC, subgroupRows: "nearest" })).toBeNull());
});

describe("the result carries the original subgroups", () => {
  const b = build(sheet(fixture.values, { excludedRows: fixture.excluded_rows.map((r) => r - 1) }), {}, { range: { from: 2, to: 19 } });
  const five = [11, 21, 31, 40, 50.5];
  const panel = (name: string) => ({ name, values: five, center: 30, ucl: Array(5).fill(45), lcl: Array(5).fill(15), beyond_limits: name === "X-bar" ? [4] : [], flagged: [], violations: [] });
  const result = {
    id: "control-chart" as const,
    data: { chart: "xbar-r" as const, n_subgroups: 5, subgroup_size: 2, panels: [panel("X-bar"), panel("R")], sigma_within: 1, grand_mean: 30, dispersion_mean: 2,
      constants: null, out_of_control: 1, subgroup_sizes: [2, 2, 3, 1, 2], singleton_subgroups: [3], missing_observations: 8 },
  };
  const out = describeResult(result, ["m"], 0.05, null, undefined, trace(b));
  it("in the tables: number, worksheet rows and n of each point", () => {
    expect(out.tables[1].columns.slice(0, 5)).toEqual(["point", "subgroup", "worksheet rows", "n", "value"]);
    expect(out.tables[1].rows.map((r) => r.slice(0, 4))).toEqual([[1, 1, "3, 5", 2], [2, 2, "6, 8", 2], [3, 4, "12-14", 3], [4, 5, "16", 1], [5, 6, "18-19", 2]]);
    const summary = new Map(out.tables[0].rows.map((r) => [r[0], r[1]]));
    expect(summary.get("subgroups with fewer values")).toBe("1-2, 5-6");
    expect(summary.get("subgroups with no usable value")).toBe("3");
    expect(summary.get("single-observation subgroups")).toMatch(/^5 \(/);
  });
  it("in the sentence, the chart and its export", () => {
    expect(out.sentence).toMatch(/X-bar chart point 5 \(subgroup 6\)/);
    expect(out.sentence).toMatch(/Fewer values in subgroups 1-2, 5-6 \(n = 1 to 2\)\. No usable value in subgroup 3: left off\./);
    if (out.spc?.kind !== "chart") throw new Error("no chart");
    expect(spcFigureSpec(out.spc.result, out.spc.pointNames).point_labels).toEqual(["subgroup 1", "subgroup 2", "subgroup 4", "subgroup 5", "subgroup 6"]);
  });
  const save = (spc: SpcParams, t?: SubgroupTrace) =>
    statisticalTestAnalysisResult("r", null, "control-chart", { ...DEFAULT_SELECTION, x: 0 }, { ...DEFAULT_PARAMS, spc: spcForSave("control-chart", spc, t) }, ["m"], out);
  const mode = (r: ReturnType<typeof save>) => (r.parameters as { params: { spc: { subgroupMode: string } } }).params.spc.subgroupMode;
  const spc: SpcParams = { ...DEFAULT_SPC, chart: "xbar-r", subgroupSize: 3 };
  it("a saved run with short subgroups reopens here, and an older release (which knows two modes) does not offer to rerun it", () => {
    const saved = save(spc, trace(b));
    expect(["column", "size"]).not.toContain(mode(saved));
    expect(statisticalTestRecipe(saved)?.params.spc).toEqual(spc);
  });
  it("a saved run both rules agree on keeps the mode every release reads", () => {
    expect(mode(save(spc))).toBe("size");
    expect(mode(save({ ...spc, subgroupRows: "usable" }, { ...trace(b)!, rule: "usable" }))).toBe("size");
  });
});

describe("numberRanges / fixedSubgroups edges", () => {
  it("joins runs and cuts a long list", () => {
    expect(numberRanges([1, 2, 3, 5])).toBe("1-3, 5");
    expect(numberRanges([])).toBe("");
    expect(numberRanges([1, 3, 5], 2)).toBe("1, 3, …");
  });
  it("a very long sheet with gaps throughout is described, not crashed on", () => {
    const n = 600_000;
    const cut = fixedSubgroups(Array.from({ length: n }, (_, i) => (i % 3 === 0 ? NaN : 1)), { ids: Array.from({ length: n }, (_, i) => i), from: 0, to: n - 1 }, 3, "worksheet");
    if (typeof cut === "string") throw new Error(cut);
    expect(subgroupNotes(cut.trace!)[1]).toBe("Fewer values in subgroups 1-200000 (n = 2).");
  });
  it("counts rows from the window, not from the first usable value", () => {
    const cut = fixedSubgroups([NaN, 2, 3, 4], { ids: [4, 5, 6, 7], from: 4, to: 7 }, 2, "worksheet");
    expect(typeof cut !== "string" && cut.groups).toEqual([[null, 2], [3, 4]]);
  });
});

describe("the one-point-per-row note", () => {
  const rows = { ids: [4, 5, 6, 7], from: 4, to: 7 };

  it("claims no skipped row when the range only starts late", () => {
    const note = subgroupNotes(pointRowTrace([[1, 2, 3, 4]], rows)!).join(" ");
    expect(note).toContain("point 1 is worksheet row 5");
    expect(note).not.toMatch(/skipped|across the gap/);
  });

  it("says the running sum crosses a gap when there is one", () => {
    const note = subgroupNotes(pointRowTrace([[1, NaN, 3, 4]], rows)!).join(" ");
    expect(note).toMatch(/skipped, and a moving range or running sum continues across the gap/);
  });
});
