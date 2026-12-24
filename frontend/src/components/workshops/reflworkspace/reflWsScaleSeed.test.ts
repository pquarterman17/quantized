import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { xrrDataset } from "../reflectivity/reflFit.testkit";
import { applyFitted } from "./reflWsModelOps";
import { fromLegacy } from "./reflWsFromLegacy";
import { fileIntensity, plateauLevel, reconcileScale, SCALE_ESTIMATED_NOTE, SCALE_FROM_FILE_NOTE, SCALE_MIXED_NOTE, scaleFromFile, scaleMixedNote, scaleSeed } from "./reflWsScaleSeed";
import { patchSetValue } from "./reflWsSetValues";
import { setSetFree } from "../../../lib/reflWsSetSharing";
import type { WsModel } from "./reflWsTypes";

const file = (id: string, intensity?: unknown, extra: Partial<Dataset> = {}): Dataset => {
  const base = xrrDataset(id);
  const metadata = intensity === undefined ? base.data.metadata : { ...base.data.metadata, intensity };
  return { ...base, ...extra, data: { ...base.data, metadata } } as Dataset;
};
const bound = (m: WsModel, ...ids: string[]): WsModel => ({
  ...m,
  data: ids.map((id) => ({ sample: "S1" as const, channel: { datasetId: id, rCol: 0, drCol: 1, dqCol: 2, dqIsFwhm: false, spin: "none" as const } })),
});
const fresh = (): WsModel => fromLegacy({ layers: [], presets: [], radiation: "xray" });
const base = (): WsModel => {
  const m = fresh();
  return { ...m, layers: [{ id: "a" }, { id: "b" }] as unknown as WsModel["layers"] };
};
const user = (m: WsModel, value: number): WsModel => {
  const { scaleSource: _s, ...rest } = m.globals;
  return { ...m, globals: { ...rest, scale: { ...m.globals.scale, value } } };
};

describe("the intensity a file states", () => {
  it("is a finite positive number, nothing else", () => {
    expect(fileIntensity(file("a", 0.86))).toBe(0.86);
    for (const bad of [0, -1, NaN, Infinity, "0.86", null]) expect(fileIntensity(file("a", bad))).toBeNull();
    expect(fileIntensity(file("a"))).toBeNull();
  });
});

describe("what the bound files say", () => {
  const m = base();
  it("one file, or several with the same value (1e-6 relative): that value", () => {
    expect(scaleSeed(bound(m, "a"), [file("a", 0.8628)])).toEqual({ kind: "value", value: 0.8628 });
    expect(scaleSeed(bound(m, "a", "b"), [file("a", 0.8628), file("b", 0.8628 * (1 + 5e-7))])).toMatchObject({ kind: "value", value: 0.8628 });
    // the same file bound twice (two cross sections) is one file
    expect(scaleSeed(bound(m, "a", "a"), [file("a", 0.5)])).toEqual({ kind: "value", value: 0.5 });
  });
  it("different values, or only some files stating one: mixed, and never a silent choice", () => {
    expect(scaleSeed(bound(m, "a", "b"), [file("a", 0.8), file("b", 0.9)]).kind).toBe("mixed");
    expect(scaleSeed(bound(m, "a", "b"), [file("a", 0.8), file("b")]).kind).toBe("mixed");
    expect(scaleSeed(bound(m, "a", "b"), [file("a", 0.8), file("b", 0.8 * (1 + 1e-4))]).kind).toBe("mixed");
  });
  it("a file that says exactly 1 was never fitted: the fitted value of the others is used", () => {
    // refl1d's four files of one spin-flip measurement: ++ and -- carry the fitted intensity, the two flips say 1.
    const four = [file("a", 0.8628), file("b", 1), file("c", 1), file("d", 0.8628)];
    expect(scaleSeed(bound(m, "d", "a", "b", "c"), four)).toEqual({ kind: "value", value: 0.8628 });
    expect(scaleSeed(bound(m, "b", "c"), four)).toEqual({ kind: "value", value: 1 });
    expect(scaleSeed(bound(m, "a", "b", "e"), [...four, file("e", 0.9)]).kind).toBe("mixed");
  });
  it("1 beside a start that is only the unit's or the data's is a second opinion: mixed", () => {
    const other = (unit: string): Dataset => ({ ...file("u"), data: { ...file("u").data, values: [[3e6, 1, 1], [3e6, 1, 1]], units: [unit, unit, ""] } }) as Dataset;
    for (const unit of ["%", "cps", "counts"]) expect(scaleSeed(bound(m, "b", "u"), [file("b", 1), other(unit)]).kind, unit).toBe("mixed");
  });
  it("no file states one, or nothing is bound: none; a file still loading: wait", () => {
    expect(scaleSeed(bound(m, "a"), [file("a")]).kind).toBe("none");
    expect(scaleSeed(m, [file("a", 0.8)]).kind).toBe("none");
    expect(scaleSeed(bound(m, "a"), [file("a", 0.8, { pending: {} } as Partial<Dataset>)]).kind).toBe("wait");
  });
});

describe("reconciling the scale", () => {
  const sets = [file("a", 0.8628), file("b"), file("c", 0.5)];
  it("a starting scale takes the file's value and says so", () => {
    const m = reconcileScale(bound(base(), "a"), sets);
    expect(m.globals.scale.value).toBe(0.8628);
    expect(m.globals.scaleSource).toBe("file");
    expect(scaleFromFile(m)).toBe(SCALE_FROM_FILE_NOTE);
    expect(m.globals.scale.vary).toBe(false); // free or fixed is not touched
  });
  it("rebinding follows the data: another file's value, none puts the starting 1 back", () => {
    let m = reconcileScale(bound(base(), "a"), sets);
    m = reconcileScale(bound(m, "c"), sets);
    expect(m.globals.scale.value).toBe(0.5);
    m = reconcileScale(bound(m, "b"), sets);
    expect(m.globals.scale.value).toBe(1);
    expect(m.globals.scaleSource).toBe("default");
    expect(scaleFromFile(m)).toBeNull();
  });
  it("files that disagree keep the starting 1 and say so in one sentence", () => {
    const m = reconcileScale(bound(base(), "a", "c"), sets);
    expect(m.globals.scale.value).toBe(1);
    expect(scaleMixedNote(m, sets)).toBe(SCALE_MIXED_NOTE);
    expect(scaleMixedNote(bound(base(), "a"), sets)).toBeNull();
    // and a seeded value falls back to 1 when a second, different file joins
    const seeded = reconcileScale(bound(base(), "a"), sets);
    expect(reconcileScale(bound(seeded, "a", "c"), sets).globals.scale.value).toBe(1);
  });
  it("a scale the user typed, a restored one or a constrained one is never overwritten", () => {
    const typed = user(bound(base(), "a"), 2.5);
    expect(reconcileScale(typed, sets)).toBe(typed);
    const constrained = { ...bound(base(), "a"), constraints: [{ id: "c1", target: "scale", expr: "1" }] };
    expect(reconcileScale(constrained, sets)).toBe(constrained);
    // even a typed 1 (what the old guess `value === 1` would have taken for untouched)
    const typedOne = user(bound(base(), "a"), 1);
    expect(reconcileScale(typedOne, sets)).toBe(typedOne);
  });
  it("waits for a lazy file instead of putting the scale back to 1", () => {
    const seeded = reconcileScale(bound(base(), "a"), sets);
    const lazy = [file("a", undefined, { pending: {} } as Partial<Dataset>)];
    expect(reconcileScale(seeded, lazy)).toBe(seeded);
  });
  it("a model built with a scale of its own (a restored fit) is not seeded", () => {
    const legacy = fromLegacy({ layers: [], presets: [], radiation: "xray", globals: { scale: 1, background: 0 } });
    expect(legacy.globals.scaleSource).toBeUndefined();
    const m = bound(legacy, "a");
    expect(reconcileScale(m, sets)).toBe(m);
  });
});

describe("an edit makes the scale the user's", () => {
  const seeded = (): WsModel => reconcileScale(bound(base(), "a"), [file("a", 0.8)]);
  it("typing, freeing, bounding: through the store", () => {
    for (const patch of [{ value: 1.5 }, { vary: true }, { min: 0.1 }, { max: 3 }]) {
      useReflWorkspace.setState({ model: seeded() });
      useReflWorkspace.getState().setGlobal("scale", patch);
      expect(useReflWorkspace.getState().model?.globals.scaleSource).toBeUndefined();
    }
    useReflWorkspace.setState({ model: seeded() });
    useReflWorkspace.getState().setGlobal("background", { value: 3 });
    expect(useReflWorkspace.getState().model?.globals.scaleSource).toBe("file"); // the background is not the scale
    useReflWorkspace.getState().setGlobal("scale", { value: 0.8 }); // no change: still the file's
    expect(useReflWorkspace.getState().model?.globals.scaleSource).toBe("file");
  });
  it("applying a fit", () => {
    expect(applyFitted(seeded(), { scale: 0.7 }).globals.scaleSource).toBeUndefined();
    const same = seeded();
    expect(applyFitted(same, { scale: 0.8 })).toBe(same);
  });
});

it("fits a scale that was only estimated from the data, until the user says otherwise", () => {
  const m = bound(base(), "a");
  const estimated = file("a", 2.7e6);
  estimated.data.metadata["intensity_estimate"] = true;
  const seeded = reconcileScale(m, [estimated]);
  expect(seeded.globals.scale).toMatchObject({ value: 2.7e6, vary: true });
  expect(scaleFromFile(seeded)).toBe(SCALE_ESTIMATED_NOTE);
  const held = patchSetValue(seeded, "S1", "scale", { vary: false });
  expect(reconcileScale(held, [estimated])).toBe(held);
  // Ticked or unticked through the sharing path, which keeps the source: the choice stands.
  for (const [from, set] of [[seeded, estimated], [reconcileScale(m, [file("a", 0.5)]), file("a", 0.5)]] as const) {
    const flipped = setSetFree(from, "scale", !from.globals.scale.vary);
    expect(flipped.globals.scaleSource).toBe(from.globals.scaleSource);
    expect(reconcileScale(flipped, [set])).toBe(flipped);
  }
});

it("a held estimate stays when the data move or disagree; a file that states its intensity still sets it", () => {
  const cps = (id: string, level: number): Dataset => ({ ...file(id), data: { ...file(id).data, values: [[level, 1, 1], [level, 1, 1]], units: ["cps", "cps", ""] } }) as Dataset;
  const held = setSetFree(reconcileScale(bound(base(), "a"), [cps("a", 1000)]), "scale", false);
  expect(reconcileScale(held, [cps("a", 900)])).toBe(held);
  const two = { ...held, data: bound(held, "a", "b").data };
  expect(reconcileScale(two, [cps("a", 1000), cps("b", 9e6)])).toBe(two);
  expect(reconcileScale(held, [file("a", 0.8)]).globals.scale).toMatchObject({ value: 0.8, vary: false });
});

describe("a curve that is not divided by the beam", () => {
  const curve = (id: string, unit: string, level: number, over: Partial<Dataset> = {}): Dataset =>
    ({ id, name: id, data: { time: [1, 2, 3, 4, 5], values: [0.9, 1, 0.95, 0.1, 0.001].map((r) => [r * level, 1, 1]), labels: ["I", "dI", "dQ"], units: [unit, unit, ""], metadata: {} }, ...over }) as unknown as Dataset;
  it("starts at its plateau, fitted: a joined or raw scan in counts per second, or counts", () => {
    for (const unit of ["counts/s", "cps", "kcps", "counts"]) {
      const m = reconcileScale(bound(fresh(), "a"), [curve("a", unit, 3e6)]);
      expect(m.globals.scale.value, unit).toBeCloseTo(0.95 * 3e6, 0);
      expect(m.globals.scale.vary).toBe(true);
      expect(scaleFromFile(m)).toBe(SCALE_ESTIMATED_NOTE);
    }
  });
  it("R in percent starts at 100, not fitted; R itself and an unknown unit stay at 1", () => {
    const pct = reconcileScale(bound(fresh(), "a"), [curve("a", "%", 100)]);
    expect(pct.globals.scale).toMatchObject({ value: 100, vary: false });
    for (const unit of ["", "R", "arb. units"]) expect(reconcileScale(bound(fresh(), "a"), [curve("a", unit, 3e6)]).globals.scale.value).toBe(1);
  });
  it("leaves excluded points out, and a scale the user typed alone", () => {
    expect(plateauLevel(curve("a", "cps", 100, { excludedRows: [0, 1, 2] }), 0)).toBeCloseTo(10, 9);
    const typed = user(bound(fresh(), "a"), 7);
    expect(reconcileScale(typed, [curve("a", "cps", 3e6)])).toBe(typed);
  });
  it("several curves of one beam share a start; a level far off is said, not averaged", () => {
    expect(scaleSeed(bound(fresh(), "a", "b"), [curve("a", "cps", 1000), curve("b", "cps", 1100)])).toMatchObject({ kind: "value", estimate: true });
    expect(scaleSeed(bound(fresh(), "a", "b"), [curve("a", "cps", 1000), curve("b", "cps", 9000)]).kind).toBe("mixed");
  });
});
