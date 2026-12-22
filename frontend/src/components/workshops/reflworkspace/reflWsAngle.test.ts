import { describe, expect, it } from "vitest";

import { decodeWsModel } from "../reflectivity/reflFitWsCodec";
import { decodeCurves } from "../reflectivity/reflFitCurvesCodec";
import { curveDatasets, expectedCurveDatasets, liveCurves, savedCurves } from "../reflectivity/reflFitCurves";
import { reflFitFigurePage } from "../reflectivity/reflFitFigure";
import { encodeStored } from "../reflectivity/reflFitCodec";
import type { ReflFitResult } from "../../../lib/api/reflectivity";
import type { WsModel, WsParam } from "../../../lib/reflWsModel";
import { compile } from "./reflWsCompile";
import { makeModel } from "./modelPane.testkit";
import { applyFitted } from "./reflWsModelOps";
import { fromFitResult, fromSavedCurves, rChips, rPanel, sldChips, sldPanel, anglePanel, type WsCurve, type WsResultLike } from "./reflWsPlots";
import { FIELD_LABEL, fromShown, toShown, targetOptions, visibleFields } from "./modelPaneView";
import { showsAngle } from "./reflWsAngle";

const p = (value: number, vary = false, min: number | null = null, max: number | null = null): WsParam => ({ value, vary, min, max });
const chan = (spin: WsModel["data"][number]["channel"]["spin"], i = 0): WsModel["data"][number] => ({
  channel: { datasetId: "d", rCol: 1 + i, drCol: null, dqCol: null, dqIsFwhm: false, spin },
  sample: "S1",
});
const FOUR = (["+", "+-", "-+", "-"] as const).map(chan);
const withLayer = (m: WsModel, at: number, patch: Partial<WsModel["layers"][number]>): WsModel => ({
  ...m,
  layers: m.layers.map((l, i) => (i === at ? { ...l, ...patch } : l)),
});
const flipModel = (): WsModel => withLayer(makeModel({ data: FOUR }), 1, { msld: p(1.5e-6, true), mangle: p(40, true) });

describe("when the angle exists", () => {
  it("is absent from an ordinary fit, polarised or not", () => {
    for (const data of [[], [chan("+"), chan("-", 1)]]) {
      const m = makeModel({ data });
      expect(showsAngle(m)).toBe(false);
      expect(compile(m).params.some((r) => r.name.endsWith(".mangle"))).toBe(false);
      expect(visibleFields(data.length > 0, showsAngle(m))).not.toContain("mangle");
      expect(targetOptions(m, data.length > 0).some((o) => o.value.endsWith(".mangle"))).toBe(false);
    }
  });

  it("appears when a flip channel is bound, or a layer has a non-zero or free angle", () => {
    expect(showsAngle(makeModel({ data: [chan("+-")] }))).toBe(true);
    expect(showsAngle(makeModel({ data: [chan("-+")] }))).toBe(true);
    expect(showsAngle(withLayer(makeModel(), 1, { mangle: p(30) }))).toBe(true);
    expect(showsAngle(withLayer(makeModel(), 1, { mangle: p(0, true) }))).toBe(true);
  });

  it("is sent in degrees, never scaled, with 0 to 180 as its default bounds", () => {
    const m = withLayer(makeModel({ data: FOUR }), 1, { msld: p(1.5e-6), mangle: p(40, true) });
    const row = compile(m).params.find((r) => r.name === "L1.mangle")!;
    expect(row).toMatchObject({ value: 40, vary: true, min: 0, max: 180 });
    // not on the ambient, which has no magnetisation
    expect(compile(m).params.some((r) => r.name === "L0.mangle")).toBe(false);
    expect(toShown("mangle", 40)).toBe(40);
    expect(fromShown("mangle", 40)).toBe(40);
    expect(toShown("msld", 1.5e-6)).toBe(1.5);
    expect(FIELD_LABEL.mangle).toBe("angle");
  });

  it("is a constraint target, can be tied, and takes the fitted value back", () => {
    const m = flipModel();
    const names = targetOptions(m, true).map((o) => o.value);
    expect(names).toContain("L1.mangle");
    expect(names).toContain("L2.mangle");
    const tied = { ...m, constraints: [{ id: "c", target: "L2.mangle", expr: "L1.mangle" }] };
    const rows = compile(tied).params;
    expect(rows.find((r) => r.name === "L2.mangle")?.tie).toBe("L1.mangle");
    const back = applyFitted(m, { "L1.mangle": 62.5 });
    expect(back.layers[1].mangle.value).toBe(62.5);
    expect(back.layers[1].mangle.vary).toBe(true);
  });
});

describe("what the server would refuse is said before a request", () => {
  const problems = (m: WsModel): string[] => compile(m).problems;

  it("a flip channel with no magnetic layer", () => {
    expect(problems(makeModel({ data: FOUR }))).toEqual([expect.stringMatching(/needs a magnetic layer/)]);
    expect(problems(flipModel())).toEqual([]);
  });

  it("a flip channel with a graded layer or a second stack is computed, so not refused", () => {
    const graded = withLayer(flipModel(), 1, { graded: { knots: [1e-6, 2e-6], method: "pchip" } });
    expect(problems(graded)).toEqual([]);
    const mix = { ...flipModel(), mixture: { layers: flipModel().layers, fraction: p(0.5) } };
    expect(problems(mix)).toEqual([]);
    const tilt = withLayer(makeModel({ data: [chan("+"), chan("-", 1)] }), 1, { msld: p(1e-6), mangle: p(40, true) });
    expect(problems({ ...tilt, mixture: { layers: tilt.layers, fraction: p(0.5) } })).toEqual([]);
  });

  it("a free angle with no polarised channel", () => {
    const m = withLayer(makeModel({ data: [chan("none")] }), 1, { mangle: p(30, true), msld: p(1e-6) });
    expect(problems(m)[0]).toMatch(/polarised channel/);
  });

  it("an ordinary polarised fit is never refused for the angle", () => {
    expect(problems(withLayer(makeModel({ data: [chan("+"), chan("-", 1)] }), 1, { msld: p(1e-6, true) }))).toEqual([]);
  });
});

describe("saving and reopening", () => {
  it("a model with an angle survives the stored form, and a record from before it opens as angle 0", () => {
    const m = flipModel();
    const back = decodeWsModel(JSON.parse(JSON.stringify(encodeStored(m))));
    expect(back.layers[1].mangle).toEqual({ value: 40, vary: true, min: null, max: null });
    expect(back.data.map((d) => d.channel.spin)).toEqual(["+", "+-", "-+", "-"]);
    const old = JSON.parse(JSON.stringify(encodeStored(makeModel())));
    for (const l of old.layers) delete l.mangle;
    expect(decodeWsModel(old).layers.every((l) => l.mangle.value === 0 && !l.mangle.vary)).toBe(true);
  });
});

// ── plots ────────────────────────────────────────────────────────────────────

const z = [-50, 0, 50, 100, 150];
const fit = (): WsResultLike & { magnetic_profiles: NonNullable<WsResultLike["magnetic_profiles"]> } => ({
  weighting: "dr",
  curves: (["+", "+-", "-+", "-"] as const).map((spin, k) => ({
    label: `file · R${spin} (${spin})`, spin, set: "S1", q: [0.01, 0.02, 0.03], r: [1e-2 * 10 ** -k, 0, -1e-6], dr: [1e-4, 1e-4, 1e-4],
    model: [1e-2 * 10 ** -k, 1e-5, 0], residual: [0, 0, 0],
  })),
  sld_profiles: [
    { spin: "+", set: "S1", z, sld: [0, 5e-6, 5e-6, 5e-6, 2e-6] },
    { spin: "-", set: "S1", z, sld: [0, 2e-6, 2e-6, 2e-6, 2e-6] },
  ],
  magnetic_profiles: [{ set: "S1", z, nuclear: [0, 4e-6, 4e-6, 4e-6, 2e-6], magnetic: [0, 1e-6, 1e-6, 1e-6, 0], angle: [null, 40, 40, 40, null] }],
});

describe("four curves and the magnetic profile", () => {
  const input = fromFitResult(fit());

  it("is ONE data set of four cross sections: one chip, one decade, four distinct marks", () => {
    const chips = rChips(input);
    expect(chips.map((c) => c.name)).toEqual(["file"]);
    expect(chips.map((c) => c.exponent)).toEqual([null]);
    expect(chips[0].marks?.map((m) => m.spin)).toEqual(["++", "+-", "-+", "--"]);
    expect(new Set(chips[0].marks?.map((m) => m.glyph)).size).toBe(4);
    const looks = rPanel(input)!.looks.filter((l) => !l.edge);
    expect(new Set(looks.map((l) => l.index))).toEqual(new Set([0]));
    // never offset from each other: all four are drawn at the one decade
    const col = (k: number) => (rPanel(input)!.payload.data[1 + 2 * k] as (number | null)[]).find((v) => v != null);
    expect(col(0)).toBeCloseTo(1e-2, 12);
    expect(col(1)).toBeCloseTo(1e-3, 12);
  });

  it("keeps non-positive points off the log axis, as for any curve", () => {
    const panel = rPanel(input)!;
    const col = (k: number) => panel.payload.data[1 + 2 * k] as (number | null)[];
    // the flip data with a zero and a negative point: both become gaps, the positive point stays
    expect(col(1).filter((v) => v != null)).toHaveLength(1);
    expect(col(1).every((v) => v == null || v > 0)).toBe(true);
    expect((panel.payload.data[2 + 2 * 1] as (number | null)[]).every((v) => v == null || v > 0)).toBe(true);
  });

  it("draws nuclear and magnetic SLD instead of the two spin profiles, and the angle below", () => {
    expect(input.sld).toEqual([]);
    const panel = sldPanel(input)!;
    expect(panel.payload.series.map((s) => s.label)).toEqual(["SLD nuclear", "SLD magnetic"]);
    // the nuclear SLD on the left axis in 10^-6 A^-2, the magnetic SLD on the right axis in the chosen unit
    expect(panel.payload.data[1]).toEqual([0, 4, 4, 4, 2]);
    expect(panel.payload.data[2]).toEqual([0, 1, 1, 1, 0]);
    expect(panel.payload.series.map((s) => s.axis)).toEqual([0, 1]);
    expect(sldChips(input).map((c) => c.name)).toEqual(["nuclear", "magnetic"]);
    const angle = anglePanel(input)!;
    expect(angle.payload.data[1]).toEqual([null, 40, 40, 40, null]);
    expect(angle.payload.yTitle).toBe("angle (°)");
  });

  it("leaves a collinear fit's SLD pane exactly as it was", () => {
    const plain = fromFitResult({ ...fit(), magnetic_profiles: undefined, curves: fit().curves.filter((c) => c.spin === "+" || c.spin === "-") });
    expect(plain.sld).toHaveLength(2);
    expect(anglePanel(plain)).toBeNull();
    expect(rChips(plain).map((c) => c.name)).toEqual(["file"]);
    expect(rChips(plain)[0].marks?.map((m) => m.spin)).toEqual(["++", "--"]);
  });
});

describe("the profile is stored with the fit and exported", () => {
  const res = { ...fit(), magnetic_profiles: fit().magnetic_profiles } as unknown as ReflFitResult;

  it("survives the stored form and draws the same pane after reopening", () => {
    const saved = savedCurves(res, undefined, true);
    expect(saved.magnetic).toHaveLength(1);
    const back = decodeCurves(JSON.parse(JSON.stringify(encodeStored(saved))));
    expect(back?.magnetic?.[0]).toMatchObject({ set: "S1", z, angle: [null, 40, 40, 40, null] });
    const reopened = fromSavedCurves(back!, "dr");
    expect(anglePanel(reopened)?.payload.data[1]).toEqual([null, 40, 40, 40, null]);
    expect(reopened.sld).toEqual([]);
  });

  it("a record without it decodes with none", () => {
    const old = savedCurves({ ...res, magnetic_profiles: undefined }, undefined, true);
    expect(old.magnetic).toBeUndefined();
    expect(decodeCurves(JSON.parse(JSON.stringify(encodeStored(old))))?.magnetic).toBeUndefined();
  });

  it("the worksheet and the figure name the flip channels and carry the angle in degrees", () => {
    const curves = liveCurves(res);
    const sets = curveDatasets(curves, null, [], { weighting: "dr", radiation: "neutron" });
    expect(sets.map((s) => s.name)).toEqual([
      "Reflectivity fit model (++)", "Reflectivity fit model (+-)", "Reflectivity fit model (-+)", "Reflectivity fit model (--)",
      "Reflectivity fit SLD (+)", "Reflectivity fit SLD (-)", "Reflectivity fit magnetic profile", "Reflectivity fit offset curves",
    ]);
    expect(sets.length).toBe(expectedCurveDatasets(curves));
    const mag = sets.find((s) => s.name.endsWith("magnetic profile"))!;
    expect(mag.data.labels).toEqual(["nuclear SLD", "magnetic SLD", "angle"]);
    expect(mag.data.units).toEqual(["Å⁻²", "Å⁻²", "deg"]);
    const ids = sets.map((_, i) => `ds${i}`);
    let n = 0;
    const { figures } = reflFitFigurePage({ ids, curves, weighting: "dr", base: "fit" }, { figure: () => `f${n++}`, page: "pg", now: "t" });
    const names = figures.map((f) => f.name);
    expect(names).toContain("fit magnetisation angle");
    expect(names).toContain("fit SLD");
    // R(Q), residuals, SLD, angle: no figure is made for the two spin profiles it replaces
    expect(names).toHaveLength(4);
  });
});

describe("the curve type carries flip spins", () => {
  it("accepts +- and -+ as a curve's spin", () => {
    const c: WsCurve = { label: "x", spin: "+-", set: "S1", q: [], r: [], model: [] };
    expect(c.spin).toBe("+-");
  });
});
