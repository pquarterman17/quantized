// The join of the two lanes on the model: sharing states with a data set taken away or switched off, in every state. The first
// data set can go (the next takes its place and nothing shared is lost); off then on gives the identical request.

import { describe, expect, it } from "vitest";

import { appendSample } from "../../../lib/reflWsLayerOps";
import { removeDataSet } from "../../../lib/reflWsRemoveSet";
import { applySetSharing, readSetSharing, setSetValue, setValueOf } from "../../../lib/reflWsSetSharing";
import type { ChannelBinding } from "../reflectivity/reflFitData";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { compile } from "./reflWsCompile";
import { setOff } from "./reflWsDataOps";
import { fromLegacy } from "./reflWsFromLegacy";
import { applySharing, readSharing, setSharedValue, valueOf, type Choice } from "./reflWsSharing";
import type { SampleId, WsModel } from "./reflWsTypes";

const NI = "layer-1";
const ids: SampleId[] = ["S1", "S2", "S3", "S4"];
const bind = (spin: ChannelBinding["spin"]): ChannelBinding => ({ datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin });

function film(): WsModel {
  let m = fromLegacy({
    layers: [
      { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
      { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 },
      { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
    ],
    presets: TEST_PRESETS,
    radiation: "neutron",
  });
  for (let k = 1; k < 4; k++) m = (appendSample(m) as { model: WsModel }).model;
  m = { ...m, samples: m.samples.map((s, k) => ({ ...s, label: ["1 T", "300 mT", "40 mT", "5 mT"][k] })), data: ids.flatMap((sample) => [{ sample, channel: bind("+") }, { sample, channel: bind("-") }]) };
  // distinct numbers so a mix-up shows
  for (const [k, id] of ids.entries()) m = setSharedValue(m, NI, "msld", id, { value: (k + 1) * 1e-7 });
  return m;
}

const choose = (m: WsModel, c: Choice): WsModel => {
  const r = applySharing(m, NI, "msld", c);
  if ("refused" in r) throw new Error(r.refused);
  return r;
};
const CHOICES: [string, Choice][] = [
  ["shared", { state: "shared" }],
  ["separate", { state: "separate" }],
  ["groups A A B B", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } }],
  ["groups A B B A", { state: "groups", letters: { S1: "A", S2: "B", S3: "B", S4: "A" } }],
  ["fixed", { state: "fixed" }],
];

/** What each remaining data set shows, by name: the magnetic SLD of the film and the scale. */
function shown(m: WsModel): Record<string, [number, number]> {
  return Object.fromEntries(m.samples.filter((s) => m.data.some((d) => d.sample === s.id)).map((s) => [s.label, [valueOf(m, NI, "msld", s.id)?.value ?? NaN, setValueOf(m, "scale", s.id).value] as [number, number]]));
}

describe("a new data set", () => {
  it("starts with its own scale and its own magnetic SLD, and the shared background", () => {
    const m = film();
    expect(readSetSharing(m, "scale").structure).toBe("separate");
    expect(readSetSharing(m, "background").structure).toBe("shared");
    expect(readSharing(m, NI, "msld")?.structure).toBe("separate");
  });
});

describe("taking a data set away", () => {
  for (const [name, choice] of CHOICES) {
    it(`the first one, magnetic SLD ${name}: the others keep their numbers and their groups, and no data set is empty`, () => {
      let m = choose(film(), choice);
      m = setSetValue(m, "scale", "S3", { value: 0.7 });
      const before = shown(m);
      const out = removeDataSet(m, "S1");
      const want = { ...before };
      delete want["1 T"];
      expect(shown(out)).toEqual(want);
      expect(out.samples.map((s) => s.id)).toEqual(["S1", "S2", "S3"]);
      expect(out.samples.map((s) => s.label)).toEqual(["300 mT", "40 mT", "5 mT"]);
      expect(out.data.map((d) => d.sample)).toEqual(["S1", "S1", "S2", "S2", "S3", "S3"]);
      // the groups that were: the data sets that shared a value still do
      const was = readSharing(m, NI, "msld") as NonNullable<ReturnType<typeof readSharing>>;
      const now = readSharing(out, NI, "msld") as NonNullable<ReturnType<typeof readSharing>>;
      const names = ["", "1 T", "300 mT", "40 mT", "5 mT"];
      const together = (info: typeof was, a: string, b: string, label: (id: string) => string): boolean => info.sets.some((x) => label(x) === a) && info.leaders[info.sets.find((x) => label(x) === a) as string] === info.leaders[info.sets.find((x) => label(x) === b) as string];
      const newLabel = (id: string): string => out.samples.find((s) => s.id === id)?.label ?? "";
      const oldLabel = (id: string): string => names[Number(id.slice(1))];
      for (const [a, b] of [["300 mT", "40 mT"], ["40 mT", "5 mT"], ["300 mT", "5 mT"]]) expect(together(now, a, b, newLabel), `${a} with ${b}`).toBe(together(was, a, b, oldLabel));
      expect(now.free).toBe(was.free);
    });
  }

  it("a middle data set that led a group hands the number to the next member", () => {
    const m = choose(film(), { state: "groups", letters: { S1: "A", S2: "B", S3: "B", S4: "B" } });
    const out = removeDataSet(m, "S2");
    expect(valueOf(out, NI, "msld", "S3")?.value).toBe(valueOf(m, NI, "msld", "S3")?.value);
    expect(valueOf(out, NI, "msld", "S4")?.value).toBe(valueOf(m, NI, "msld", "S3")?.value);
    expect(readSharing(out, NI, "msld")?.structure).toBe("groups");
  });

  it("the last data set cannot go", () => {
    const one = removeDataSet(removeDataSet(removeDataSet(film(), "S4"), "S3"), "S2");
    expect(removeDataSet(one, "S1")).toBe(one);
  });
});

describe("switching a data set off and on", () => {
  for (const [name, choice] of CHOICES) {
    for (const off of ["S1", "S2", "S3", "S4"] as const) {
      it(`magnetic SLD ${name}, ${off} off: it is not in the request, the group carries on, and on again is the identical request`, () => {
        let m = choose(film(), choice);
        m = applySetSharing(m, "scale", { state: "groups", letters: { S1: "A", S2: "A", S3: "B", S4: "B" } }) as WsModel;
        const whole = compile(m);
        const away = setOff(m, off, true);
        const c = compile(away);
        expect(c.problems).toEqual([]);
        expect(c.params.some((p) => p.name.startsWith(`${off}.`))).toBe(false);
        // every group still has one value that is free exactly when the group is fitted, and nothing is tied to what is not sent
        const names = new Set(c.params.map((p) => p.name));
        for (const p of c.params) if (p.tie) expect(names.has(p.tie), `${p.name} ties to ${p.tie}`).toBe(true);
        const msld = (cc: typeof c): number => cc.params.filter((p) => /L1\.msld$/.test(p.name) && p.vary && !p.tie).length;
        const info = readSharing(m, NI, "msld") as NonNullable<ReturnType<typeof readSharing>>;
        const alive = ids.filter((id) => id !== off);
        // one fitted value per group that still has a data set, and none when the value is fixed
        expect(msld(c)).toBe(info.free ? new Set(alive.map((id) => info.letters[id])).size : 0);
        expect(msld(whole)).toBe(info.free ? new Set(ids.map((id) => info.letters[id])).size : 0);
        const back = compile(setOff(away, off, false));
        expect(back.params).toEqual(whole.params);
        expect(back.channels.map((x) => x.stack)).toEqual(whole.channels.map((x) => x.stack));
      });
    }
  }

  it("the first one off, everything separate: only values a curve reads are fitted, and no unused scale is sent (the server refuses one)", () => {
    let m = choose(film(), { state: "separate" });
    m = applySetSharing(m, "scale", { state: "separate" }) as WsModel;
    const c = compile(setOff(m, "S1", true));
    expect(c.problems).toEqual([]);
    expect(c.params.some((p) => p.name === "scale")).toBe(false);
    expect(c.params.find((p) => p.name === "L1.msld")?.vary).toBe(false);
    expect(c.params.filter((p) => p.vary && /scale|msld/.test(p.name)).map((p) => p.name).sort()).toEqual(["S2.L1.msld", "S2.scale", "S3.L1.msld", "S3.scale", "S4.L1.msld", "S4.scale"]);
  });

  it("the first one off while a formula reads its own scale: a sentence, not a refused request", () => {
    let m = applySetSharing(film(), "scale", { state: "separate" }) as WsModel;
    m = { ...m, constraints: [{ id: "c1", target: "S2.scale", expr: "scale * 0.9" }] };
    expect(compile(m).problems).toEqual([]);
    expect(compile(setOff(m, "S1", true)).problems.join()).toContain("switched off");
  });
});
