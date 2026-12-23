// Dragging the selected layer: pixels to values and back, what a drag writes (the same as typing the number), and what a drag
// refuses. The sharing tests run for every data set of eight, the first included, in every state.

import { describe, expect, it } from "vitest";

import { perAngstromSq } from "../../../lib/reflMagUnit";
import { appendSample } from "../../../lib/reflWsLayerOps";
import type { ChannelBinding } from "../reflectivity/reflFitData";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { axesOf, depthAt, draggedValue, dragTarget, keyStep, pickHandle, scopeNote, typedValue, valueAtY, withinLimits, writeDrag, xOf, yOf, type Axes, type Hit } from "./reflWsDrag";
import { plotHandles } from "./reflWsDragHandles";
import { probeOf, widened } from "./reflWsDragWiden";
import { fromLegacy } from "./reflWsFromLegacy";
import { applySharing, setSharedValue, valueOf, type Choice } from "./reflWsSharing";
import { stripOf } from "./reflWsStrip";
import type { SampleId, WsModel } from "./reflWsTypes";

const bind = (spin: ChannelBinding["spin"]): ChannelBinding => ({ datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin });
const IDS: SampleId[] = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"];

const AXES: Axes = { left: 40, top: 10, width: 400, height: 200, min: -50, max: 350, y: [0, 10], y2: [0, 2] };

function stack(): WsModel {
  const m = fromLegacy({
    layers: [
      { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
      { preset: "Nickel", thickness: 100, roughness: 4, sld: 0 },
      { preset: "Nickel", thickness: 60, roughness: 5, sld: 0 },
      { preset: "Nickel", thickness: 40, roughness: 6, sld: 0 },
      { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
    ],
    presets: TEST_PRESETS,
    radiation: "neutron",
  });
  return { ...m, data: [{ sample: "S1", channel: bind("+") }, { sample: "S1", channel: bind("-") }] };
}

/** Eight data sets of two cross sections each, with a distinct magnetic SLD in each. */
function eight(): WsModel {
  let m = stack();
  for (let k = 1; k < 8; k++) m = (appendSample(m) as { model: WsModel }).model;
  m = { ...m, data: IDS.flatMap((sample) => [{ sample, channel: bind("+") }, { sample, channel: bind("-") }]) };
  const mid = m.layers[2].id;
  for (const [k, id] of IDS.entries()) m = setSharedValue(m, mid, "msld", id, { value: (k + 1) * 1e-7 });
  return m;
}
const ID = (m: WsModel, i: number): string => m.layers[i].id;
const msldOf = (m: WsModel, id: SampleId): number => valueOf(m, m.layers[2].id, "msld", id)?.value ?? NaN;
const num = (x: number): number => Number(x.toPrecision(10));

describe("pixels and values", () => {
  it("depth and height round-trip", () => {
    for (const d of [-50, 0, 123.4, 350]) expect(depthAt(AXES, xOf(AXES, d))).toBeCloseTo(d, 9);
    for (const v of [0, 3.3, 10]) expect(valueAtY(AXES, yOf(AXES, v, 0), 0)).toBeCloseTo(v, 9);
    for (const v of [0, 0.7, 2]) expect(valueAtY(AXES, yOf(AXES, v, 1), 1)).toBeCloseTo(v, 9);
  });
  it("a pointer move is a value change in the units of its own axis", () => {
    // 400 px for 400 A: 1 px = 1 A. 200 px for 10 (1e-6 A^-2): 1 px = 0.05. 200 px for 2 on the magnetic axis: 1 px = 0.01.
    expect(draggedValue("thickness", 60, 25, 0, AXES, "sld")).toBeCloseTo(85, 9);
    expect(draggedValue("thickness", 60, -80, 0, AXES, "sld")).toBe(0);
    expect(draggedValue("roughness", 5, 4, 0, AXES, "sld", 1)).toBeCloseTo(9, 9);
    expect(draggedValue("roughness", 5, 4, 0, AXES, "sld", -1)).toBeCloseTo(1, 9);
    expect(draggedValue("sld", 4e-6, 0, -20, AXES, "sld")).toBeCloseTo(5e-6, 15);
    expect(draggedValue("msld", 1e-6, 0, 10, AXES, "sld")).toBeCloseTo(0.9e-6, 15);
    // in kA/m the magnetic axis is in kA/m: 10 px up is 0.1 kA/m, stored back as Å^-2
    expect(draggedValue("msld", 0, 0, -10, AXES, "kam")).toBeCloseTo(0.1 / perAngstromSq("kam"), 15);
  });
  it("a drawn frame with no ranges gives no axes", () => {
    expect(axesOf(null)).toBeNull();
    expect(axesOf({ left: 0, width: 10, top: 0, height: 10, min: 0, max: 1 })).toBeNull();
  });
  it("what is written is what the cell shows: the same number typing would store", () => {
    expect(typedValue("thickness", 99.99999, "sld")).toBe(100);
    expect(typedValue("sld", 4.0123456e-6, "sld")).toBeCloseTo(4.0123e-6, 12);
    expect(withinLimits({ value: 1, vary: true, min: 0.5, max: 2 }, 3)).toBe(2);
    expect(withinLimits({ value: 1, vary: true, min: null, max: null }, -3)).toBe(-3);
  });
  it("a key moves 2 px of the scale on show, Shift 20 px", () => {
    expect(keyStep("thickness", AXES, "sld", false)).toBeCloseTo(2, 9);
    expect(keyStep("thickness", AXES, "sld", true)).toBeCloseTo(20, 9);
    expect(keyStep("sld", AXES, "sld", false)).toBeCloseTo(0.1e-6, 15);
  });
});

describe("thickness: the layer changes, its neighbour keeps its own, everything above shifts", () => {
  it("changing the middle layer leaves the layers beside it alone", () => {
    const m = stack();
    const next = writeDrag(m, ID(m, 2), "thickness", "S1", 90);
    expect(next.layers.map((l) => l.thickness.value)).toEqual([0, 100, 90, 40, 0]);
    const before = stripOf(m.layers, m.repeats);
    const after = stripOf(next.layers, next.repeats);
    const seg = (s: ReturnType<typeof stripOf>, i: number) => s.layers.find((l) => l.layerId === ID(m, i))!;
    expect(seg(after, 3).from).toBe(seg(before, 3).from); // below: untouched
    expect(seg(after, 3).to - seg(after, 3).from).toBe(40);
    expect(seg(after, 2).to - seg(after, 2).from).toBe(90);
    expect(num(seg(after, 1).from - seg(before, 1).from)).toBe(30); // above: shifted by the change
    expect(seg(after, 1).to - seg(after, 1).from).toBe(100);
  });
  it("a layer in a repeat moves with all of its repeats", () => {
    const m0 = stack();
    const m = { ...m0, repeats: [{ id: "repeat-1", layerIds: [ID(m0, 2), ID(m0, 3)], count: 3 }] };
    const next = writeDrag(m, ID(m, 2), "thickness", "S1", 80);
    const s = stripOf(next.layers, next.repeats);
    const mine = s.layers.filter((l) => l.layerId === ID(m, 2));
    expect(mine).toHaveLength(3);
    for (const l of mine) expect(l.to - l.from).toBe(80);
    expect(s.total).toBe(100 + 3 * (80 + 40));
  });
});

describe("what a drag writes: sharing in every state, for each of eight data sets", () => {
  const CHOICES: [string, Choice, (id: SampleId) => string][] = [
    ["shared", { state: "shared" }, () => "A"],
    ["separate", { state: "separate" }, (id) => id],
    ["groups", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B", S5: "C", S6: "C", S7: "D", S8: "D" } }, (id) => "ABCD"[Math.floor((IDS.indexOf(id)) / 2)]],
  ];
  for (const [name, choice, group] of CHOICES) {
    it(`${name}: dragging the magnetic SLD changes exactly the chosen data set's group`, () => {
      const base0 = eight();
      const r = applySharing(base0, ID(base0, 2), "msld", choice);
      expect("refused" in r).toBe(false);
      const base = r as WsModel;
      const before = Object.fromEntries(IDS.map((id) => [id, msldOf(base, id)]));
      for (const chosen of IDS) {
        const next = writeDrag(base, ID(base, 2), "msld", chosen, 7.5e-6);
        for (const id of IDS) {
          const same = group(id) === group(chosen);
          expect(msldOf(next, id), `${name}: chose ${chosen}, looking at ${id}`).toBe(same ? 7.5e-6 : before[id]);
        }
      }
    });
  }
  it("fixed or fitted does not change, nor do the limits", () => {
    const base0 = eight();
    for (const [fit, choice] of [[true, { state: "separate" }], [false, { state: "fixed" }]] as [boolean, Choice][]) {
      const base = applySharing(base0, ID(base0, 2), "msld", choice) as WsModel;
      for (const chosen of IDS) {
        const was = valueOf(base, ID(base, 2), "msld", chosen)!;
        const now = valueOf(writeDrag(base, ID(base, 2), "msld", chosen, 3e-6), ID(base, 2), "msld", chosen)!;
        expect(now.vary).toBe(was.vary);
        expect(now.min).toBe(was.min);
        expect(now.max).toBe(was.max);
        expect(now.vary).toBe(fit && was.vary);
      }
    }
  });
  it("a value typed and the same value dragged leave the same model", () => {
    const base = applySharing(eight(), ID(eight(), 2), "msld", { state: "separate" }) as WsModel;
    for (const chosen of IDS) {
      const typed = setSharedValue(base, ID(base, 2), "msld", chosen, { value: 4.2e-6 });
      expect(JSON.stringify(writeDrag(base, ID(base, 2), "msld", chosen, 4.2e-6))).toBe(JSON.stringify(typed));
    }
  });
  it("every kind is draggable for every data set, the first included", () => {
    const m = eight();
    for (const id of IDS) for (const kind of ["thickness", "roughness", "sld", "msld"] as const) expect(dragTarget(m, ID(m, 2), kind, id).ok, `${kind} for ${id}`).toBe(true);
  });
});

describe("what a drag refuses, in one sentence", () => {
  const why = (m: WsModel, i: number, kind: Parameters<typeof dragTarget>[2]): string => {
    const t = dragTarget(m, ID(m, i), kind, "S1");
    if (t.ok) throw new Error("expected a refusal");
    return t.why;
  };
  it("a value a constraint of the user's sets, and one tied to another", () => {
    const m = { ...stack(), constraints: [{ id: "c1", target: "L2.roughness", expr: "L1.roughness" }, { id: "c2", target: "L3.thickness", expr: "100 - L2.thickness" }] };
    expect(why(m, 2, "roughness")).toMatch(/constraint you wrote/);
    expect(why(m, 3, "thickness")).toMatch(/constraint you wrote/);
    expect(dragTarget(m, ID(m, 1), "roughness", "S1").ok).toBe(true); // the source of a tie is free
    expect(dragTarget(m, ID(m, 2), "thickness", "S1").ok).toBe(true);
  });
  it("a graded layer's SLD, a drifting period, a superlattice's top roughness", () => {
    const m0 = stack();
    const graded = { ...m0, layers: m0.layers.map((l, i) => (i === 2 ? { ...l, graded: { knots: [1e-6, 2e-6], method: "linear" as const } } : l)) };
    expect(why(graded, 2, "sld")).toMatch(/graded/);
    expect(dragTarget(graded, ID(graded, 2), "thickness", "S1").ok).toBe(true);
    const group = { id: "repeat-1", layerIds: [ID(m0, 2), ID(m0, 3)], count: 4 };
    const drifting = { ...m0, repeats: [{ ...group, drift: { on: true, thickness: { value: 0.02, vary: false, min: null, max: null }, roughness: { value: 0, vary: false, min: null, max: null } } }] };
    expect(why(drifting, 2, "thickness")).toMatch(/drift/);
    expect(why(drifting, 3, "roughness")).toMatch(/drift/);
    expect(dragTarget(drifting, ID(m0, 2), "sld", "S1").ok).toBe(true);
    const topped = { ...m0, repeats: [{ ...group, topRoughness: { value: 2, vary: false, min: null, max: null } }] };
    expect(why(topped, 2, "roughness")).toMatch(/top roughness/);
    expect(dragTarget(topped, ID(m0, 3), "roughness", "S1").ok).toBe(true);
  });
  it("what does not exist: the ambient and the substrate have no thickness, the ambient no roughness, unpolarised data no magnetism", () => {
    const m = stack();
    expect(why(m, 0, "thickness")).toMatch(/no thickness/);
    expect(why(m, 4, "thickness")).toMatch(/no thickness/);
    expect(why(m, 0, "roughness")).toMatch(/no roughness/);
    expect(dragTarget(m, ID(m, 4), "roughness", "S1").ok).toBe(true);
    const plain = { ...m, data: [{ sample: "S1" as const, channel: bind("none") }] };
    expect(why(plain, 2, "msld")).toMatch(/polarised/);
  });
});

describe("the handles on the plot", () => {
  const frame = { ...AXES };
  const m = stack();
  const strip = stripOf(m.layers, m.repeats);
  it("the selected film layer has thickness, two roughness arrows, SLD and magnetic SLD; the substrate no thickness", () => {
    const kinds = (i: number) => plotHandles(m, strip, ID(m, i), "S1", "sld", frame).map((h) => h.id).sort();
    expect(kinds(2)).toEqual(["msld", "roughness-1", "roughness1", "sld", "thickness"]);
    expect(kinds(4)).not.toContain("thickness");
    expect(kinds(4)).toContain("roughness1");
  });
  it("a locked value's handle says why, and the others do not", () => {
    const locked = { ...m, constraints: [{ id: "c", target: "L2.roughness", expr: "L1.roughness" }] };
    const hs = plotHandles(locked, stripOf(locked.layers, locked.repeats), ID(m, 2), "S1", "sld", frame);
    expect(hs.find((h) => h.kind === "roughness")?.locked).toMatch(/constraint/);
    expect(hs.find((h) => h.kind === "thickness")?.locked).toBeNull();
  });
});

describe("which handle a pointer means", () => {
  const bar = (id: string, kind: Hit["kind"], y: number): Hit => ({ id, kind, ax: 100, ay: y, bx: 200, by: y });
  it("the nearest bar, not the first", () => {
    const hits = [bar("sld", "sld", 100), bar("msld", "msld", 106)];
    expect(pickHandle(hits, 150, 101)?.id).toBe("sld");
    expect(pickHandle(hits, 150, 105)?.id).toBe("msld");
    expect(pickHandle(hits, 150, 140)).toBeNull();
  });
  it("on the same line, thickness beats roughness beats SLD beats magnetic SLD, always in that order", () => {
    const hits = [bar("msld", "msld", 100), bar("sld", "sld", 100)];
    expect(pickHandle(hits, 150, 100)?.id).toBe("sld");
    expect(pickHandle([...hits].reverse(), 150, 100)?.id).toBe("sld");
    const edge: Hit = { id: "thickness", kind: "thickness", ax: 150, ay: 0, bx: 150, by: 200 };
    expect(pickHandle([...hits, edge], 150, 101)?.id).toBe("thickness");
  });
  it("an arrow is its short stroke", () => {
    const arrow: Hit = { id: "roughness1", kind: "roughness", side: 1, ax: 300, ay: 90, bx: 300, by: 104 };
    expect(pickHandle([arrow], 305, 97)?.id).toBe("roughness1");
    expect(pickHandle([arrow], 330, 97)).toBeNull();
  });
});

describe("whom a drag reaches, said in the readout", () => {
  it("every data set when shared, its group, or itself", () => {
    const base = eight();
    const id = ID(base, 2);
    const set = (c: Choice): WsModel => applySharing(base, id, "msld", c) as WsModel;
    expect(scopeNote(set({ state: "shared" }), id, "msld", "S3")).toBe(" · all data sets");
    expect(scopeNote(set({ state: "separate" }), id, "msld", "S3")).toBe(" · this data set only");
    expect(scopeNote(set({ state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B", S5: "C", S6: "C", S7: "D", S8: "D" } }), id, "msld", "S3")).toBe(" · its group");
    expect(scopeNote(stack(), ID(stack(), 2), "msld", "S1")).toBe(""); // one data set: nothing to say
  });
});

describe("the held scale makes room once, when the dragged thing nears its end", () => {
  const held = { x: [0, 400] as const, y: [0, 10] as const, y2: [0, 2] as const };
  it("holds while the thing is comfortably inside, widens one end by a quarter of the range near it, never shrinks", () => {
    expect(widened(held, "x", 300)).toBeNull();
    expect(widened(held, "x", 390)).toEqual({ ...held, x: [0, 390 + 100] });
    expect(widened(held, "x", 450)?.x).toEqual([0, 550]);
    expect(widened(held, "y", 0.2)?.y).toEqual([0.2 - 2.5, 10]);
    expect(widened(held, "y2", 1.97)?.y2).toEqual([0, 1.97 + 0.5]);
    expect(widened(held, "y2", 1)).toBeNull();
  });
  it("what a pixel means for the running drag is the press's, however far the view has widened", () => {
    // draggedValue reads only the axes it is given, and the session gives it the press's: widening the held view never reaches it.
    expect(draggedValue("thickness", 100, 40, 0, AXES, "sld")).toBeCloseTo(140, 9);
  });
  it("the probe of a thickness drag is the layer's surface-side edge, of an SLD drag its height on the left axis", () => {
    const m = stack();
    const next = writeDrag(m, ID(m, 2), "thickness", "S1", 90);
    expect(probeOf(next, ID(m, 2), "thickness", "S1", 90, "sld")).toEqual({ axis: "x", v: 40 + 90 });
    expect(probeOf(m, ID(m, 2), "sld", "S1", 4e-6, "sld")).toEqual({ axis: "y", v: 4 });
    expect(probeOf(m, ID(m, 2), "msld", "S1", 1e-6, "sld")).toEqual({ axis: "y2", v: 1 });
  });
});
