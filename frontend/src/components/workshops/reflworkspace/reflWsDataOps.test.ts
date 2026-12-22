import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import type { SampleId, WsModel } from "../../../lib/reflWsModel";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import type { ChannelBinding } from "../reflectivity/reflFitData";
import { addSpecs, bindSpecs, dataSetViews, isDifferentFilm, moveRow, removeSet, rename, rowOff, rowWindow, setDifferentFilm, setOff } from "./reflWsDataOps";
import { columnStem, companions, libraryGroups, specsOf, splitFile } from "./reflWsGroups";
import { starterModel } from "./reflWsModelOps";
import { compile } from "./reflWsCompile";

const ch = (datasetId: string, rCol: number, spin: ChannelBinding["spin"]): ChannelBinding => ({ datasetId, rCol, drCol: rCol + 1, dqCol: null, dqIsFwhm: false, spin });
const pnr = (name: string): { name: string; channels: ChannelBinding[] } => ({ name, channels: [ch(name, 1, "+"), ch(name, 3, "-")] });
const base = (): WsModel => starterModel(TEST_PRESETS, "neutron");
const file = (id: string, name: string, labels: string[], metadata: Record<string, unknown> = {}): Dataset =>
  ({ id, name, data: { time: [0.01, 0.02, 0.03], values: [0, 1, 2].map(() => labels.map(() => 1)), labels, units: labels.map(() => ""), metadata } }) as unknown as Dataset;

describe("grouping into data sets", () => {
  it("names a column before its spin", () => {
    expect(["R1++", "R2--", "R++", "R+-", "Rpp", "R 3 mm"].map(columnStem)).toEqual(["R1", "R2", "R", "R", "R", "R 3"]);
  });

  it("one file with the same spin columns under different names is one data set per name", () => {
    const f = file("f", "film.refl", ["dQ", "R1++", "dR1++", "R1--", "dR1--", "R2++", "dR2++", "R2--", "dR2--"]);
    const sets = specsOf([f]);
    expect(sets.map((s) => s.name)).toEqual(["R1", "R2"]);
    expect(sets.map((s) => s.channels.map((c) => c.spin))).toEqual([["+", "-"], ["+", "-"]]);
  });

  it("a PNR file with plain spin columns, or an uneven split, stays one data set named by the file", () => {
    expect(specsOf([file("f", "pair.refl", ["dQ", "R++", "dR++", "R--", "dR--"])]).map((s) => [s.name, s.channels.length])).toEqual([["pair.refl", 2]]);
    const f = file("g", "odd.refl", ["dQ", "R1++", "dR1++", "R1--", "dR1--", "R2++", "dR2++"]);
    expect(specsOf([f]).map((s) => s.name)).toEqual(["odd.refl"]);
    expect(splitFile(f, []).length).toBe(1);
  });

  it("the files of one refl1d stem are one data set, one cross section from each", () => {
    const meta = (p: string) => ({ polarization: p });
    const files = [
      file("a", "film.refl.datA", ["Q", "R", "dR"], meta("++")),
      file("b", "film.refl.datD", ["Q", "R", "dR"], meta("--")),
      file("c", "other.refl", ["Q", "R", "dR"]),
    ];
    const sets = specsOf(files);
    expect(sets.map((s) => s.name)).toEqual(["film", "other.refl"]);
    expect(sets[0].channels.map((c) => c.spin)).toEqual(["+", "-"]);
    expect(companions(files[0], files).map((f) => f.id)).toEqual(["a", "b"]);
    expect(companions(files[2], files).map((f) => f.id)).toEqual(["c"]);
  });

  it("the library offers what is not bound yet, a stem as one entry", () => {
    const files = [file("a", "film.refl.datA", ["Q", "R", "dR"]), file("b", "film.refl.datB", ["Q", "R", "dR"]), file("c", "x.refl", ["Q", "R", "dR"]), file("d", "empty", [])];
    const groups = libraryGroups(files, new Set(["c"]));
    expect(groups.map((g) => [g.name, g.files.length])).toEqual([["film", 2]]);
    expect(libraryGroups(files, new Set()).map((g) => g.name)).toEqual(["film", "x.refl"]);
  });
});

describe("binding and editing data sets", () => {
  const four = (): WsModel => bindSpecs(base(), ["1 T", "300 mT", "40 mT", "5 mT"].map((n) => pnr(n))).model;

  it("binds one sample per data set, named, with each magnetic SLD starting separate", () => {
    const m = four();
    expect(m.samples.map((s) => [s.id, s.label])).toEqual([["S1", "1 T"], ["S2", "300 mT"], ["S3", "40 mT"], ["S4", "5 mT"]]);
    expect(m.data.map((d) => d.sample)).toEqual(["S1", "S1", "S2", "S2", "S3", "S3", "S4", "S4"]);
    const film = m.layers[1];
    expect(Object.keys(film.perSample).sort()).toEqual(["S2", "S3", "S4"]);
    expect(film.perSample.S3?.msld).toEqual(film.msld);
    // the request: four stacks, a free magnetic SLD of its own for each but the primary
    const c = compile(m);
    expect(c.channels.map((x) => x.stack)).toEqual([null, null, "S2", "S2", "S3", "S3", "S4", "S4"]);
  });

  it("binding again replaces the data sets and takes the ones that are no longer needed away with their values", () => {
    const m = bindSpecs(four(), [pnr("only")]).model;
    expect(m.samples.map((s) => s.id)).toEqual(["S1"]);
    expect(m.layers.every((l) => Object.keys(l.perSample).length === 0)).toBe(true);
    expect(m.data).toHaveLength(2);
  });

  it("holds 8 data sets and 32 cross sections, and counts what it could not take", () => {
    const many = Array.from({ length: 10 }, (_, i) => pnr(`s${i}`));
    const r = bindSpecs(base(), many);
    expect(dataSetViews(r.model)).toHaveLength(8);
    expect(r.skipped).toBe(2);
    const wide = { name: "wide", channels: Array.from({ length: 5 }, (_, i) => ch("w", i, "none")) };
    const full = addSpecs(bindSpecs(base(), [wide, wide, wide, wide, wide, wide, wide]).model, [wide, wide]);
    expect(full.model.data.length).toBeLessThanOrEqual(32);
    expect(full.skipped).toBeGreaterThan(0);
  });

  it("switches a data set, or one cross section, on and off without losing it", () => {
    const m = four();
    const off = setOff(m, "S2", true);
    expect(dataSetViews(off).map((v) => v.on)).toEqual(["all", "none", "all", "all"]);
    expect(rowOff(m, 0, true).data[0].off).toBe(true);
    expect(dataSetViews(rowOff(m, 0, true))[0].on).toBe("some");
    expect(setOff(off, "S2", false)).toEqual(m);
    expect(rowOff(m, 0, false)).toBe(m);
  });

  it("gives a cross section its own Q range, and takes it away again", () => {
    const m = rowWindow(four(), 1, { qMin: 0.02, qMax: 0.1 });
    expect(m.data[1].channel).toMatchObject({ qMin: 0.02, qMax: 0.1 });
    const back = rowWindow(m, 1, { qMin: null, qMax: null });
    expect(back).toEqual(four());
    expect(rowWindow(m, 1, { qMin: 0.02 })).toBe(m);
  });

  it("renames in place, and keeps the old name for a blank one", () => {
    const m = four();
    expect(rename(m, "S2", "  300 mT field  ").samples[1].label).toBe("300 mT field");
    expect(rename(m, "S2", "   ")).toBe(m);
  });

  it("adds data sets after the ones there, and removes one with its own values", () => {
    const m = addSpecs(four(), [pnr("extra")]).model;
    expect(m.samples.map((s) => s.id)).toEqual(["S1", "S2", "S3", "S4", "S5"]);
    expect(m.layers[1].perSample.S5?.msld).toBeDefined();
    const gone = removeSet(m, "S3");
    expect(gone.samples.map((s) => s.id)).toEqual(["S1", "S2", "S4", "S5"]);
    expect(gone.layers[1].perSample.S3).toBeUndefined();
    expect(gone.data.some((d) => d.sample === "S3")).toBe(false);
    // the last data set stays: a model needs data to fit
    expect(removeSet(bindSpecs(base(), [pnr("one")]).model, "S1").data).toHaveLength(2);
  });

  it("moves a cross section to another data set, or to a new one; a data set left empty goes", () => {
    const m = four();
    const moved = moveRow(m, 1, "S2");
    expect(moved.data[1].sample).toBe("S2");
    const fresh = moveRow(m, 3, "new");
    expect(fresh.samples.map((s) => s.id)).toContain("S5");
    expect(fresh.data[3].sample).toBe("S5");
    const lone = moveRow(moveRow(m, 4, "S1"), 5, "S1");
    expect(lone.samples.map((s) => s.id)).not.toContain("S3");
    expect(moveRow(m, 0, "S1")).toBe(m);
  });

  it("a different film gets its own structure values from the shared ones, and gives them up again", () => {
    const m = four();
    expect(isDifferentFilm(m, "S2")).toBe(false);
    const own = setDifferentFilm(m, "S2", true);
    expect(isDifferentFilm(own, "S2")).toBe(true);
    expect(own.layers[1].perSample.S2).toMatchObject({ thickness: m.layers[1].thickness, sld: m.layers[1].sld, roughness: m.layers[1].roughness });
    expect(own.layers[1].perSample.S2?.msld).toEqual(m.layers[1].msld); // the magnetic SLD is the data set's own either way
    expect(compile(own).params.some((p) => p.name === "S2.L1.thickness")).toBe(true);
    const back = setDifferentFilm(own, "S2", false);
    expect(isDifferentFilm(back, "S2")).toBe(false);
    expect(back.layers[1].perSample.S2?.msld).toBeDefined();
    // a number typed for it is set aside, not lost: it is there when the film is different again
    const typed = { ...own, layers: own.layers.map((l, i) => (i === 1 ? { ...l, perSample: { ...l.perSample, S2: { ...l.perSample.S2, thickness: { value: 321, vary: true, min: null, max: null } } } } : l)) };
    expect(setDifferentFilm(setDifferentFilm(typed, "S2", false), "S2", true).layers[1].perSample.S2?.thickness?.value).toBe(321);
    expect(setDifferentFilm(m, "S1" as SampleId, true)).toBe(m);
  });
});
