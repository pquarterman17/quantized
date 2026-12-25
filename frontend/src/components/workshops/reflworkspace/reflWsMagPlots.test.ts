import { describe, expect, it } from "vitest";

import { decodeCurves } from "../reflectivity/reflFitCurvesCodec";
import { curveDatasets, liveCurves, savedCurves } from "../reflectivity/reflFitCurves";
import { MAGNETIC_BAND_LABELS, bandDatasets } from "../reflectivity/reflDreamBands";
import { makeDataset, makeRecord } from "../reflectivity/reflFit.testkit";
import { dreamResult } from "../reflectivity/reflFit.testkit";
import { reflFitFigurePage } from "../reflectivity/reflFitFigure";
import { encodeStored } from "../reflectivity/reflFitCodec";
import type { ReflFitResult } from "../../../lib/api/reflectivity";
import { sharedNuclearNote } from "./reflWsMagPlots";
import { anglePanel, fromFitResult, fromSavedCurves, sldChips, sldPanel, type WsBandsLike, type WsResultLike } from "./reflWsPlots";

const z = [-50, 0, 50, 100, 150];
const pct = (v: (number | null)[]) => ({ lo95: v.map((x) => (x == null ? x : x - 2)), lo68: v.map((x) => (x == null ? x : x - 1)), median: v, hi68: v.map((x) => (x == null ? x : x + 1)), hi95: v.map((x) => (x == null ? x : x + 2)) });
const S1 = "stack 1 · 75.0 %";
const S2 = "stack 2 · 25.0 %";

const fit = (nuclear2 = [0, 4e-6, 4e-6, 4e-6, 2e-6]): WsResultLike => ({
  weighting: "dr",
  curves: (["+", "+-", "-+", "-"] as const).map((spin, k) => ({ label: spin, spin, set: "S1", q: [0.01, 0.02], r: [1e-2 * 10 ** -k, 1e-3], dr: [1e-4, 1e-4], model: [1e-2 * 10 ** -k, 1e-3], residual: [0, 0] })),
  sld_profiles: [{ spin: "+", set: "S1", stack: S1, z, sld: [0, 5e-6, 5e-6, 5e-6, 2e-6] }],
  magnetic_profiles: [
    { set: "S1", stack: S1, z, nuclear: [0, 4e-6, 4e-6, 4e-6, 2e-6], magnetic: [0, 1e-6, 1e-6, 1e-6, 0], angle: [null, 0, 0, 0, null] },
    { set: "S1", stack: S2, z, nuclear: nuclear2, magnetic: [0, 1e-6, 1e-6, 1e-6, 0], angle: [null, 90, 90, 90, null] },
  ],
});

const bands = (): WsBandsLike => ({
  r_bands: [],
  sld_bands: [{ spin: "+", set: "S1", z, ...pct([0, 1, 1, 1, 0]) }],
  magnetic_bands: [
    { set: "S1", stack: "stack 1", z, nuclear: pct([0, 4e-6, 4e-6, 4e-6, 2e-6]), magnetic: pct([0, 1e-6, 1e-6, 1e-6, 0]), angle: pct([null, 0, 0, 0, null]) },
    { set: "S1", stack: "stack 2", z, nuclear: pct([0, 4e-6, 4e-6, 4e-6, 2e-6]), magnetic: pct([0, 1e-6, 1e-6, 1e-6, 0]), angle: pct([null, 80, 90, 85, null]) },
  ],
});

describe("two magnetic domains on the profile plots", () => {
  const input = fromFitResult(fit());

  it("keys every curve of every stack: the data set's colour, the second stack dashed, the stack and its share in the name", () => {
    const chips = sldChips(input);
    expect(chips.map((c) => c.name)).toEqual([`nuclear ${S1}`, `magnetic ${S1}`, `nuclear ${S2}`, `magnetic ${S2}`]);
    // one data set: one colour, the two stacks told apart by the dash
    expect(new Set(chips.map((c) => c.index)).size).toBe(1);
    expect(chips.map((c) => !!c.dash)).toEqual([false, false, true, true]);
    const panel = sldPanel(input)!;
    expect(panel.payload.series).toHaveLength(4);
    expect(panel.payload.series.map((s) => s.axis)).toEqual([0, 1, 0, 1]);
    expect(panel.looks.map((l) => !!l.dashArray)).toEqual([false, false, true, true]);
    expect(panel.looks.map((l) => l.index)).toEqual(chips.map((c) => c.index));
  });

  it("draws one angle curve per stack, in the stack's colour and dash", () => {
    const angle = anglePanel(input)!;
    expect(angle.payload.series.map((s) => s.label)).toEqual([`angle S1 ${S1}`, `angle S1 ${S2}`, "depth range"]);
    // a hidden line over the whole depth range keeps this plot as wide as the profile it is linked to
    expect(angle.looks[2]).toMatchObject({ edge: true });
    expect((angle.payload.data[3] as number[]).every((v) => v === 0)).toBe(true);
    expect(angle.payload.data[2]).toEqual([null, 90, 90, 90, null]);
    expect(angle.looks.slice(0, 2).map((l) => !!l.dash)).toEqual([false, true]);
  });

  it("says when two nuclear curves are the same curve, and only then", () => {
    expect(sharedNuclearNote(input)).toMatch(/same nuclear profile/);
    expect(sharedNuclearNote(fromFitResult(fit([0, 3e-6, 3e-6, 3e-6, 2e-6])))).toBeNull();
    expect(sharedNuclearNote(fromFitResult({ ...fit(), magnetic_profiles: fit().magnetic_profiles!.slice(0, 1) }))).toBeNull();
  });

  it("draws the DREAM bands of the profiles and the angle, null where no layer is magnetic", () => {
    const withBands = fromFitResult(fit(), bands());
    expect(withBands.bandsNotDrawn).toBeUndefined();
    const panel = sldPanel(withBands)!;
    expect(panel.bands).toHaveLength(8); // nuclear and magnetic of two stacks, each a 95 % and a 68 % band
    const angle = anglePanel(withBands)!;
    expect(angle.bands).toHaveLength(4);
    const edge = angle.payload.series.findIndex((s, i) => s.label === "band lo95" && i >= 5);
    expect((angle.payload.data[1 + edge] as (number | null)[])[0]).toBeNull();
    expect((angle.payload.data[1 + edge] as (number | null)[])[2]).toBe(88);
  });

  it("keeps the note that bands are not drawn only for a run that has no magnetic bands", () => {
    expect(fromFitResult(fit(), { ...bands(), magnetic_bands: undefined }).bandsNotDrawn).toBe(true);
    expect(fromFitResult(fit(), bands()).bandsNotDrawn).toBeUndefined();
    expect(fromFitResult(fit()).bandsNotDrawn).toBeUndefined();
  });

  it("a band of one stack never lands on the other", () => {
    const only = { ...bands(), magnetic_bands: bands().magnetic_bands!.slice(1) };
    const panel = sldPanel(fromFitResult(fit(), only))!;
    expect(panel.bands).toHaveLength(4);
    // the bands come right before the lines of the second stack, none before the first stack's
    expect(panel.payload.series.findIndex((s) => s.label === `SLD nuclear ${S1}`)).toBe(0);
  });
});

describe("kept with the fit and exported, stack by stack", () => {
  const res = fit() as unknown as ReflFitResult;

  it("the stack of each profile survives the stored form; a record without one opens as before", () => {
    const saved = savedCurves(res, undefined, true);
    const back = decodeCurves(JSON.parse(JSON.stringify(encodeStored(saved))))!;
    expect(back.magnetic?.map((m) => m.stack)).toEqual([S1, S2]);
    expect(sldChips(fromSavedCurves(back, "dr")).map((c) => c.name)).toContain(`magnetic ${S2}`);
    const old = JSON.parse(JSON.stringify(encodeStored(saved)));
    for (const m of old.magnetic) delete m.stack;
    expect(decodeCurves(old)?.magnetic?.map((m) => m.stack)).toEqual([undefined, undefined]);
  });

  it("the worksheets and figures name the stacks", () => {
    const curves = liveCurves(res);
    const sets = curveDatasets(curves, null, [], { weighting: "dr", radiation: "neutron" });
    const names = sets.map((s) => s.name).filter((n) => n.includes("magnetic profile"));
    expect(names).toEqual([`Reflectivity fit magnetic profile (${S1})`, `Reflectivity fit magnetic profile (${S2})`]);
    expect(sets.find((s) => s.name.endsWith(`(${S2})`))!.data.metadata.stack).toBe(S2);
    let n = 0;
    const { figures } = reflFitFigurePage({ ids: sets.map((_, i) => `ds${i}`), curves, weighting: "dr", base: "fit" }, { figure: () => `f${n++}`, page: "pg", now: "t" });
    const fig = figures.map((f) => f.name);
    expect(fig).toContain(`fit SLD (${S1})`);
    expect(fig).toContain(`fit SLD (${S2})`);
    expect(fig).toContain(`fit magnetisation angle (${S2})`);
  });

  it("the DREAM bands are added to the library as a worksheet per stack, nuclear, magnetic and angle", () => {
    const post = { ...dreamResult(), magnetic_bands: bands().magnetic_bands } as ReturnType<typeof dreamResult>;
    const out = bandDatasets(post, makeRecord(), [makeDataset("xrr")], "2026-09-24T11:00:00.000Z").filter((d) => d.part === "magnetic-band");
    expect(out).toHaveLength(2);
    expect(out[1].name).toMatch(/magnetic band \(stack 2\)$/);
    expect(out[1].data.labels).toEqual(MAGNETIC_BAND_LABELS);
    expect(out[1].data.labels).toHaveLength(15);
    expect(out[1].data.values[0][10]).toBeNaN(); // the angle's median where no layer is magnetic: a gap, not 0
    expect(out[1].data.values[2][10]).toBe(90);
    expect(out[1].data.units.slice(10)).toEqual(["deg", "deg", "deg", "deg", "deg"]);
  });
});

describe("the best-fit angle and a band that runs past 180", () => {
  const run = (angle: (number | null)[], median: (number | null)[]) => {
    const res = fit();
    const one = { ...res, magnetic_profiles: [{ ...res.magnetic_profiles![0], angle }] };
    const b = bands();
    const panel = anglePanel(fromFitResult(one, { ...b, magnetic_bands: [{ ...b.magnetic_bands![0], angle: pct(median) }] }))!;
    return panel.payload.data[1 + panel.payload.series.findIndex((s) => s.label.startsWith("angle"))];
  };

  it("draws the line on the band's turn, layer by layer", () => {
    expect(run([null, -179, -179, 10, null], [null, 181, 181, 12, null])).toEqual([null, 181, 181, 10, null]);
    expect(run([null, 179, 179, 179, null], [null, -181, -181, -181, null])).toEqual([null, -181, -181, -181, null]);
  });

  it("leaves a line already on the band's turn, and one with no band at its depth", () => {
    expect(run([null, 90, 90, 90, null], [null, 80, 90, 85, null])).toEqual([null, 90, 90, 90, null]);
    expect(run([null, -179, -179, -179, null], [null, null, null, null, null])).toEqual([null, -179, -179, -179, null]);
  });
});
