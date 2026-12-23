// Frozen control limits stay with the measurement they were computed on (plan SC3).

import { describe, expect, it } from "vitest";

import type { FrozenLimitSet } from "./api/statsTestsSpc";
import { spcFigureSpec } from "./spcFigureSpec";
import wireUnits from "../../../tests/fixtures/wire/spc_limit_units.json";
import { appliedSet, CONVERTIBLE, usedStatement, conversionInput, convertedLimits, convertiblePair, matchFrozen, measurementOf, statementFor } from "./spcFrozenMatch";
import { DEFAULT_PARAMS, type TestParams, type TestSelection } from "./statsTests";
import { describeSpc } from "./statsTestsResultsSpc";
import { buildSpcRequest, DEFAULT_SPC, restoreSpc } from "./statsTestsSpc";
import { baselineRequest, DEFAULT_SPC_BASELINE, freezeLimits, restoreSpcBaseline, type SpcBaseline } from "./statsTestsSpcBaseline";
import type { DataStruct } from "./types";

const LEGACY: FrozenLimitSet = {
  version: 1, revision: 1, chart: "xbar-r", center: 100, sigma_hat: 1, dispersion_mean: 2, estimator: "e", limits: "l", constants: "c",
  baseline: { start: 0, stop: 2, n_subgroups: 2, subgroup_sizes: [3, 3] }, source: { dataset_name: "Run A" },
};
const NM = { name: "thickness", unit: "nm" }, UM = { name: "thickness", unit: "µm" };
const frozen = freezeLimits({ ...DEFAULT_SPC_BASELINE, mode: "rows", from: 1, to: 2 }, { ...LEGACY, source: {} },
  { id: "d1", name: "Run A", measured: NM, revision: "f1", grouping: "fixed size 3, by worksheet rows", rows: "rows 1-6" });
const sheet = (label: string, unit: string, k = 1): DataStruct => ({
  time: [1, 2, 3, 4, 5, 6], values: [99, 100, 101, 100, 101, 102].map((v) => [v * k]), labels: [label], units: [unit], metadata: {},
});
const sel = { x: 0, y: 0, cols: [0], byCol: 0, byCol2: 0, groupMode: "columns" } as TestSelection;
const apply = (data: DataStruct, baseline: SpcBaseline = frozen, pick = sel) => {
  const p: TestParams = { ...DEFAULT_PARAMS, spc: { ...DEFAULT_SPC, chart: "xbar-r", subgroupSize: 3, baseline } };
  const out = buildSpcRequest("control-chart", data, pick, p);
  return out.ok ? (out.request.body as unknown as { frozen_limits: FrozenLimitSet }).frozen_limits : out.error;
};

describe("limits frozen for a thickness in nm", () => {
  it("apply to another nm run, also when the unit is spelled another way", () => {
    expect(apply(sheet("thickness", "nm"))).toMatchObject({ center: 100, version: 2, measured: NM, applied_to: { ...NM, how: "same" } });
    expect(apply(sheet(" thickness ", "(nm)"))).toMatchObject({ applied_to: { how: "same" } });
  });
  it("are refused for thickness in µm until they are converted, and the frozen values stay", () => {
    expect(apply(sheet("thickness", "µm", 1e-3))).toMatch(/for thickness \(nm\), and this run measures thickness \(µm\).*Convert/);
    const converted = convertedLimits(LEGACY, [0, 1e-3, 0.1])!;
    const b: SpcBaseline = { ...frozen, applied: { ...UM, converted } };
    expect(apply(sheet("thickness", "µm", 1e-3), b)).toMatchObject({
      center: 0.1, sigma_hat: 1e-3, dispersion_mean: 2e-3, measured: NM, applied_to: { ...UM, how: "converted", frozen_center: 100, frozen_sigma_hat: 1 },
    });
    expect(b.frozen).toMatchObject({ center: 100, sigma_hat: 1 });
    expect(apply(sheet("thickness", "nm"), b)).toMatchObject({ center: 100, applied_to: { how: "same" } }); // back on nm: the frozen numbers
  });
  it("are not applied in another unit on a bare confirmation, or where no conversion exists", () => {
    expect(apply(sheet("thickness", "µm"), { ...frozen, applied: UM })).toMatch(/Convert/);
    expect(apply(sheet("thickness", "K"))).toMatch(/cannot be converted/);
    expect(apply(sheet("thickness", "NM"))).toMatch(/cannot be converted/); // letter case is meaning (mT, MT)
  });
  it("wait for the user on another name (a rename, another measurement) and on a missing unit", () => {
    expect(apply(sheet("roughness", "nm"))).toMatch(/for thickness \(nm\), and this run measures roughness \(nm\).*Confirm/);
    expect(apply(sheet("thickness", ""))).toMatch(/thickness \(no unit\).*Confirm/);
    const b = { ...frozen, applied: { name: "t_film", unit: "nm" } };
    expect(apply(sheet("t_film", "nm"), b)).toMatchObject({ applied_to: { name: "t_film", how: "confirmed" } });
    expect(apply(sheet("roughness", "nm"), b)).toMatch(/Confirm/); // the statement was about t_film only
  });
  it("follow the column when the columns are reordered; two columns of one name are refused", () => {
    const two = (names: string[]): DataStruct => ({ ...sheet("a", "nm"), values: [1, 2, 3, 4, 5, 6].map((v) => [v, v]), labels: names, units: ["nm", "nm"] });
    expect(apply(two(["roughness", "thickness"]), frozen, { ...sel, x: 1 })).toMatchObject({ applied_to: { how: "same" } });
    expect(apply(two(["roughness", "thickness"]))).toMatch(/Confirm/);
    expect(apply(two(["thickness", "thickness"]))).toMatch(/rename one/);
  });
  it("are not converted onto another measurement without saying so", () => {
    const now = { name: "roughness", unit: "µm" };
    expect(matchFrozen(frozen.frozen!, undefined, now)).toMatchObject({ status: "convert", alsoConfirms: true, reason: expect.stringMatching(/If it is the same measurement, confirm/) });
    expect(matchFrozen(frozen.frozen!, undefined, UM)).not.toHaveProperty("alsoConfirms");
  });
  it("arbitrary units are not blank units: only the same text applies on its own", () => {
    const au = { ...frozen, frozen: { ...frozen.frozen!, measured: { name: "signal", unit: "a.u." } } };
    expect(apply(sheet("signal", "a.u."), au)).toMatchObject({ applied_to: { how: "same" } });
    expect(apply(sheet("signal", ""), au)).toMatch(/Confirm/);
  });
  it("a default column name identifies nothing: it is confirmed for each worksheet", () => {
    for (const name of ["Col2", "col 2", "ch3", "Column 4", "x", "B", ""]) expect(measurementOf(sheet(name, ""), 0).generic, name).toBe(true);
    for (const name of ["thickness", "Tc", "Hc2", "x_pos", "Field"]) expect(measurementOf(sheet(name, ""), 0).generic, name).toBeUndefined();
    const set = { ...frozen.frozen!, measured: { name: "Col2", unit: "" } };
    const on = (id: string) => measurementOf(sheet("Col2", ""), 0, id);
    expect(matchFrozen(set, undefined, on("d1"))).toMatchObject({ status: "confirm", reason: expect.stringMatching(/default name/) });
    const said = statementFor(on("d1"));
    expect(matchFrozen(set, said, on("d1"))).toEqual({ status: "confirmed" });
    expect(matchFrozen(set, said, on("d2")).status).toBe("confirm");
    expect(restoreSpcBaseline(JSON.parse(JSON.stringify({ ...frozen, applied: said })))?.applied).toEqual(said);
  });
  it("a statement the run did not use is not recorded with it", () => {
    const b: SpcBaseline = { ...frozen, applied: { ...UM, converted: { center: 0.1, sigma_hat: 1e-3, dispersion_mean: null } } };
    expect(usedStatement(b, NM)).not.toHaveProperty("applied");
    expect(usedStatement(b, UM)).toBe(b);
  });
  it("name the X column too", () => {
    expect(measurementOf({ ...sheet("a", "nm"), metadata: { x_column_name: "Field", x_column_unit: "Oe" } }, -1)).toEqual({ name: "Field", unit: "Oe" });
  });
});

describe("limits frozen before the measurement was recorded", () => {
  const old: SpcBaseline = { ...DEFAULT_SPC_BASELINE, mode: "frozen", frozen: LEGACY };
  it("wait for one confirmation, which is saved with the analysis", () => {
    expect(apply(sheet("thickness", "nm"), old)).toMatch(/before the measurement was recorded.*thickness \(nm\)/);
    const saved = restoreSpc(JSON.parse(JSON.stringify({ ...DEFAULT_SPC, baseline: { ...old, applied: NM } })))!;
    expect(apply(sheet("thickness", "nm"), saved.baseline)).toMatchObject({ version: 1, applied_to: { ...NM, how: "confirmed" } });
  });
  it("are not confirmed for a second unit", () => {
    expect(apply(sheet("thickness", "µm"), { ...old, applied: NM })).toMatch(/You confirmed these limits for thickness \(nm\).*new baseline/);
  });
});

describe("conversion", () => {
  it("uses the names the backend test converts", () => expect(CONVERTIBLE).toEqual(wireUnits.families));
  it("is offered only for units the backend converts, letter case kept", () => {
    expect(convertiblePair("nm", "μm")).toEqual({ from: "nm", to: "um" });
    expect(convertiblePair("Å", "nm")).toEqual({ from: "Ang", to: "nm" });
    expect(convertiblePair("degC", "K")).toEqual({ from: "degC", to: "K" });
    expect(convertiblePair("emu", "A·m²")).toEqual({ from: "emu", to: "A*m^2" });
    for (const [a, b] of [["nm", "K"], ["mT", "MT"], ["C", "K"], ["nm", ""], ["nm", "constructor"]]) expect(convertiblePair(a, b)).toBeNull();
  });
  it("moves an offset scale's center and only scales its sigma (25 ± 2 °C is 298.15 ± 2 K)", () => {
    const set = { center: 25, sigma_hat: 2, dispersion_mean: null };
    expect(conversionInput(set)).toEqual([0, 1, 25]);
    const k = convertedLimits(set, [273.15, 274.15, 298.15])!;
    expect([k.center, k.dispersion_mean]).toEqual([298.15, null]);
    expect(k.sigma_hat).toBeCloseTo(2, 10);
    for (const bad of [null, 3, [0, 1], [0, null, 1], [1, 1, 1], [1, 0, 1]]) expect(convertedLimits(set, bad)).toBeNull();
  });
});

describe("the saved record", () => {
  it("keeps the measurement, source and statement; a damaged one is not reopened", () => {
    const b = { ...frozen, applied: { ...UM, converted: { center: 0.1, sigma_hat: 1e-3, dispersion_mean: null } } };
    expect(restoreSpcBaseline(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(frozen.frozen!.source).toMatchObject({ dataset_id: "d1", revision: "f1", grouping: "fixed size 3, by worksheet rows", rows: "rows 1-6" });
    expect(restoreSpcBaseline({ ...b, frozen: { ...b.frozen, measured: undefined } })).toBeNull();
    expect(restoreSpcBaseline({ ...b, frozen: { ...b.frozen, version: 3 } })).toBeNull();
    expect(restoreSpcBaseline({ ...b, applied: { name: "x" } })).toBeNull();
    expect(restoreSpcBaseline({ ...b, applied: { ...UM, converted: { center: 1 } } })).toBeNull();
  });
  it("a new baseline is the next revision for the same measurement and the first for another", () => {
    const rows = { ...frozen, mode: "rows" as const };
    expect(baselineRequest(rows, "xbar-r", NM)).toMatchObject({ fields: { limit_revision: 2 } });
    expect(baselineRequest(rows, "xbar-r", { name: "roughness", unit: "nm" })).toMatchObject({ fields: { limit_revision: 1 } });
  });
  it("freezing again drops the statement about the earlier set", () => {
    expect(freezeLimits({ ...frozen, applied: UM }, LEGACY, { id: "d2", name: "B", measured: UM, revision: "f", grouping: "g", rows: "" }).applied).toBeUndefined();
  });
});

describe("the chart, its export and the tables", () => {
  const shown = (applied?: SpcBaseline["applied"], now = NM) => {
    const set = appliedSet(frozen.frozen!, applied, now) as FrozenLimitSet;
    const panel = { name: "X-bar", values: [100, 101], center: set.center, ucl: [102, 102], lcl: [98, 98], beyond_limits: [], violations: [], flagged: [] };
    const r = { chart: "xbar-r", n_subgroups: 2, subgroup_size: 3, panels: [panel], sigma_within: 1, grand_mean: set.center, dispersion_mean: 2, constants: null, out_of_control: 0, limits_mode: "frozen", phases: ["II", "II"], limit_set: set };
    const out = describeSpc({ id: "control-chart", data: r } as never, 0.05);
    return { out, title: spcFigureSpec(r as never).title };
  };
  it("name the measurement of the limits", () => {
    const { out, title } = shown();
    expect(title).toBe("X-bar and R chart\nFrozen limits r1: thickness (nm), from Run A");
    expect(out.sentence).toContain("Frozen limits r1: thickness (nm), from Run A.");
    expect(out.tables[0].rows).toEqual(expect.arrayContaining([["limits frozen for", "thickness (nm)"], ["limits applied to", "thickness (nm)"], ["baseline rows", "rows 1-6"]]));
  });
  it("say when the user matched or converted them", () => {
    const t = { name: "t_film", unit: "nm" };
    expect(shown(t, t).title!.replace(/\n/g, " ")).toMatch(/applied to t_film \(nm\) as confirmed$/);
    const c = shown({ ...UM, converted: { center: 0.1, sigma_hat: 1e-3, dispersion_mean: 2e-3 } }, UM);
    expect(c.title).toMatch(/, converted to µm$/);
    const r = { name: "roughness", unit: "µm" };
    expect(shown({ ...r, converted: { center: 0.1, sigma_hat: 1e-3, dispersion_mean: 2e-3 } }, r).title!.replace(/\n/g, " ")).toMatch(/converted to µm and applied to roughness as confirmed$/);
    expect(c.out.tables[0].rows).toContainEqual(["measurement match", "converted from nm at the user's request (frozen center 100, sigma-hat 1)"]);
  });
  it("wrap a long caption on the exported figure", () => {
    const t = { name: `${"film ".repeat(30)}${"x".repeat(90)}`.trim(), unit: "nm" };
    expect(Math.max(...shown(t, t).title!.split("\n").map((l) => l.length))).toBeLessThanOrEqual(70);
  });
  it("matchFrozen agrees with what the request does", () => {
    expect(matchFrozen(frozen.frozen!, undefined, NM)).toEqual({ status: "same" });
  });
});
