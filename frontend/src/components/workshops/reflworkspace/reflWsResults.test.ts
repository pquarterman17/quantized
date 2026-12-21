import { describe, expect, it } from "vitest";

import mock from "../../../../../tests/fixtures/refl_ws_mock_fit.json";
import { fittedValues, formatFitted, parseResultName, resultBadges, resultGroups, type WsParamResult } from "./reflWsResults";
import type { SavedPosterior } from "../reflectivity/reflPosterior";

const params = mock.parameters as unknown as WsParamResult[];
const ctx = {
  layerIds: ["layer-0", "layer-1", "layer-2"],
  layerNames: ["Air", "Ni", "Si"],
  samples: [{ id: "S1", label: "As grown" }, { id: "S2", label: "Annealed" }],
};

describe("results rows", () => {
  const groups = resultGroups(params, ctx);

  it("lists parameters per sample and keeps shared ones apart", () => {
    expect(groups.map((g) => g.id)).toEqual(["S1", "S2"]);
    expect(groups[0].label).toBe("As grown");
    expect(groups[0].rows.map((r) => r.name)).toEqual(["L1.thickness", "L1.msld"]);
    expect(groups[1].rows.map((r) => r.name)).toEqual(["S2.L1.thickness", "S2.L1.roughness"]);
    expect(groups[0].rows[0].label).toBe("Ni thickness");
    expect(groups[0].rows[0].unit).toBe("Å");
  });

  it("gives a free parameter its error and a derived one none", () => {
    expect(groups[0].rows[0].stderr).toBeCloseTo(0.0131424, 9);
    const derived = groups[1].rows[1];
    expect(derived.derived).toBe(true);
    expect(derived.stderr).toBeNull();
    expect(derived.expr).toBe("L1.roughness+1");
    expect(derived.flags).toEqual(["derived"]);
  });

  it("puts scale and background in a shared group when they are fitted", () => {
    const g = resultGroups([{ ...params[7], vary: true }], ctx);
    expect(g.map((x) => x.id)).toEqual(["shared"]);
    expect(parseResultName("S3.L2.sld")).toEqual({ group: "S3", layer: 2, field: "sld" });
  });
});

describe("row badges by layer id", () => {
  it("marks derived, at a bound, not determined and R-hat", () => {
    const changed = params.map((p) => (p.name === "L1.thickness" ? { ...p, at_bound: true } : p.name === "L1.msld" ? { ...p, not_determined: true } : p));
    const post = { parameters: [{ name: "L1.thickness", rhat_flag: true }] } as unknown as SavedPosterior;
    const badges = resultBadges(changed, { ...ctx, posterior: post });
    expect(badges["layer-1"]).toEqual(
      expect.arrayContaining([
        { kind: "bound", field: "thickness" },
        { kind: "rhat", field: "thickness" },
        { kind: "undetermined", field: "msld" },
        { kind: "derived", field: "roughness" },
      ]),
    );
    expect(badges["layer-0"]).toBeUndefined();
  });

  it("marks every fitted layer stale, once", () => {
    const badges = resultBadges(params, { ...ctx, stale: true });
    expect(badges["layer-1"].filter((b) => b.kind === "stale")).toHaveLength(1);
  });
});

describe("apply to model", () => {
  it("returns the fitted values by wire name and leaves derived ones out", () => {
    const v = fittedValues(params);
    expect(v["L1.thickness"]).toBeCloseTo(310.002, 6);
    expect(v["S2.L1.roughness"]).toBeUndefined();
    expect(v.scale).toBe(1);
  });
});

describe("formatted rows", () => {
  const rows = resultGroups(params, ctx).flatMap((g) => g.rows);
  const row = (name: string) => rows.find((r) => r.name === name)!;

  it("rounds the error to two figures and the value to the same place", () => {
    expect(row("L1.thickness")).toMatchObject({ valueText: "310.002", errorText: "± 0.013", unit: "Å" });
    expect(formatFitted("L1.thickness", 312.2, 15.4, false)).toMatchObject({ valueText: "312", errorText: "± 15" });
  });

  it("shows SLD-type fields in 10⁻⁶ Å⁻² without e-notation", () => {
    expect(row("L1.msld")).toMatchObject({ valueText: "1.0034", errorText: "± 0.0026", unit: "10⁻⁶ Å⁻²" });
  });

  it("fails closed: no error is a dash, never a number; derived says derived", () => {
    for (const e of [null, Number.NaN, Infinity, 0, -1]) expect(formatFitted("L1.thickness", 310, e, false).errorText).toBe("–");
    expect(row("S2.L1.roughness").errorText).toBe("derived");
  });
});
