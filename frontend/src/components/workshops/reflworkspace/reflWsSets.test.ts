// Data sets with their own values, cross sections that are switched off, a Q window per cross section: what the request
// says, and that a saved model opens with the same numbers.

import { describe, expect, it } from "vitest";

import type { SampleId, WsData, WsModel } from "../../../lib/reflWsModel";
import { activeModel } from "../../../lib/reflWsActive";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { decodeWsModel } from "../reflectivity/reflFitWsCodec";
import { buildChannel, DEFAULT_SETTINGS, type ChannelBinding } from "../reflectivity/reflFitData";
import { needsWorkspaceRecord } from "../reflectivity/reflFitRecordBuild";
import { compile } from "./reflWsCompile";
import { starterModel, applyFitted } from "./reflWsModelOps";
import { appendSample } from "../../../lib/reflWsLayerOps";
import { withOwnValue } from "./reflWsSetValues";

const bind = (spin: ChannelBinding["spin"], col: number): ChannelBinding => ({ datasetId: "d", rCol: col, drCol: null, dqCol: null, dqIsFwhm: false, spin });
const wsd = (sample: SampleId, spin: ChannelBinding["spin"], col: number, more: Partial<WsData> = {}): WsData => ({ sample, channel: bind(spin, col), ...more });

/** Four data sets of two cross sections each, S1 to S4. */
function four(): WsModel {
  let m = starterModel(TEST_PRESETS, "neutron");
  for (let k = 0; k < 3; k++) m = (appendSample(m) as { model: WsModel }).model;
  const data = (["S1", "S2", "S3", "S4"] as SampleId[]).flatMap((s, i) => [wsd(s, "+", 2 * i), wsd(s, "-", 2 * i + 1)]);
  return { ...m, data };
}

describe("a cross section that is switched off", () => {
  it("is not in the request and brings no parameter of its data set", () => {
    const m = four();
    const withScale = withOwnValue(m, "S2", "scale", { value: 0.9, vary: true, min: null, max: null });
    expect(compile(withScale).channels).toHaveLength(8);
    expect(compile(withScale).params.some((p) => p.name === "S2.scale")).toBe(true);
    const off: WsModel = { ...withScale, data: withScale.data.map((d) => (d.sample === "S2" ? { ...d, off: true as const } : d)) };
    const c = compile(off);
    expect(c.channels).toHaveLength(6);
    expect(c.channels.map((x) => x.stack)).toEqual([null, null, "S3", "S3", "S4", "S4"]);
    expect(c.params.some((p) => p.name.startsWith("S2."))).toBe(false);
    // nothing is lost: switching it on again compiles the same request as before
    const back: WsModel = { ...off, data: off.data.map((d) => ({ ...d, off: undefined })).map(({ off: _o, ...d }) => d) };
    expect(compile(back)).toEqual(compile(withScale));
  });

  it("one cross section of two: the other stays, and the model keeps both", () => {
    const m = four();
    const one: WsModel = { ...m, data: m.data.map((d, i) => (i === 1 ? { ...d, off: true as const } : d)) };
    expect(compile(one).channels.map((x) => x.binding.spin)).toEqual(["+", "+", "-", "+", "-", "+", "-"]);
    expect(one.data).toHaveLength(8);
    expect(activeModel(one).data).toHaveLength(7);
  });

  it("everything off is said, not sent", () => {
    const m = four();
    const none: WsModel = { ...m, data: m.data.map((d) => ({ ...d, off: true as const })) };
    expect(compile(none).problems.join(" ")).toMatch(/switched off/);
    expect(compile(none).channels).toHaveLength(0);
  });

  it("a tie to the value of a data set that is off moves its lead to the next one instead of reading the primary", () => {
    let m = four();
    // S3 and S4 share one magnetic SLD of layer 1: S4 follows S3.
    m = { ...m, constraints: [{ id: "g", target: "S4.L1.msld", expr: "S3.L1.msld" }] };
    const layers = m.layers.map((l, i) => (i === 1 ? { ...l, perSample: { S3: { msld: { value: 2e-6, vary: true, min: null, max: null } }, S4: { msld: { value: 2e-6, vary: true, min: null, max: null } } } } : l));
    m = { ...m, layers };
    const on = compile(m);
    expect(on.params.find((p) => p.name === "S4.L1.msld")?.tie).toBe("S3.L1.msld");
    const off: WsModel = { ...m, data: m.data.map((d) => (d.sample === "S3" ? { ...d, off: true as const } : d)) };
    const c = compile(off);
    expect(c.problems).toEqual([]);
    expect(c.params.some((p) => p.name === "S3.L1.msld")).toBe(false);
    const s4 = c.params.find((p) => p.name === "S4.L1.msld");
    expect(s4?.tie).toBeNull();
    expect(s4?.vary).toBe(true);
    expect(s4?.value).toBe(2e-6);
  });

  it("a formula that reads a value of a data set that is off is refused in a sentence", () => {
    let m = four();
    m = { ...m, constraints: [{ id: "f", target: "S4.L1.thickness", expr: "S3.L1.thickness * 2" }] };
    const layers = m.layers.map((l, i) => (i === 1 ? { ...l, perSample: { S3: { thickness: { value: 100, vary: true, min: null, max: null } } } } : l));
    const off: WsModel = { ...m, layers, data: m.data.map((d) => (d.sample === "S3" ? { ...d, off: true as const } : d)) };
    expect(compile(off).problems.join(" ")).toMatch(/S3\.L1\.thickness.*switched off/);
  });
});

describe("the values a data set has of its own", () => {
  it("are sent under their own names and named by that data set's channels only", () => {
    const m = withOwnValue(four(), "S3", "background", { value: 1e-6, vary: false, min: null, max: null });
    const c = compile(m);
    expect(c.params.find((p) => p.name === "S3.background")?.value).toBe(1e-6);
    expect(c.channels.filter((x) => x.names?.background).map((x) => x.stack)).toEqual(["S3", "S3"]);
    expect(c.channels[0].names).toBeUndefined();
  });

  it("take a fitted value back by their name, and only theirs", () => {
    const m = withOwnValue(four(), "S2", "scale", { value: 1, vary: true, min: null, max: null });
    const next = applyFitted(m, { "S2.scale": 0.93, scale: 1.2 });
    expect(next.samples.find((s) => s.id === "S2")?.scale?.value).toBe(0.93);
    expect(next.globals.scale.value).toBe(1.2);
  });

  it("make the record a workspace record, and come back from it unchanged", () => {
    const m = withOwnValue(four(), "S2", "scale", { value: 0.93, vary: true, min: 0.5, max: 1.5 });
    const off: WsModel = { ...m, data: m.data.map((d, i) => (i === 3 ? { ...d, off: true as const, channel: { ...d.channel, qMin: 0.02, qMax: 0.15 } } : d)) };
    expect(needsWorkspaceRecord(compile(m))).toBe(true);
    const again = decodeWsModel(JSON.parse(JSON.stringify(off)));
    const { scaleSource: _s, offsetSource: _o, ...globals } = off.globals;
    expect(again).toEqual({ ...off, globals });
  });
});

describe("a Q window of one cross section", () => {
  const data = { time: [0.01, 0.02, 0.05, 0.1, 0.2], values: [[1], [1], [1], [1], [1]], labels: ["R"], units: [""], metadata: {} } as never;
  const q = (b: ChannelBinding) => buildChannel(data, new Set(), b, DEFAULT_SETTINGS, "log", null, "t").channel.q;

  it("narrows only that cross section, and the settings window covers the rest", () => {
    expect(q(bind("+", 0))).toEqual([0.01, 0.02, 0.05, 0.1, 0.2]);
    expect(q({ ...bind("-", 0), qMin: 0.02, qMax: 0.1 })).toEqual([0.02, 0.05, 0.1]);
    const wide = buildChannel(data, new Set(), { ...bind("+", 0), qMax: 0.1 }, { ...DEFAULT_SETTINGS, qMin: 0.02, qMax: 0.05 }, "log", null, "t").channel;
    expect(wide.q).toEqual([0.02, 0.05, 0.1]);
    expect(wide.q_min).toBe(0.02);
    expect(wide.q_max).toBe(0.1);
  });

  it("makes the record a workspace record", () => {
    const m = four();
    const w: WsModel = { ...m, data: m.data.map((d, i) => (i === 0 ? { ...d, channel: { ...d.channel, qMin: 0.02 } } : d)) };
    expect(needsWorkspaceRecord(compile(w))).toBe(true);
  });
});

describe("old projects and saved fits", () => {
  it("a stored model from before data sets could be off, or have values of their own, opens with the same request", () => {
    const old = four();
    // exactly what an earlier release wrote: no `off`, no windows, no own values, no instrument values, labels "Sample k"
    const stored = JSON.parse(JSON.stringify({ ...old, samples: old.samples.map((s, i) => ({ id: s.id, label: `Sample ${i + 1}` })) }));
    const again = decodeWsModel(stored);
    const { scaleSource: _s, offsetSource: _o, ...globals } = old.globals;
    expect(again).toEqual({ ...old, globals, samples: stored.samples });
    expect(compile(again)).toEqual(compile({ ...old, samples: stored.samples }));
    expect(compile(again).channels.every((c) => c.names === undefined && c.divergence === undefined && c.instrument === undefined)).toBe(true);
    expect(compile(again).params.some((p) => ["theta_offset", "sample_broadening"].includes(p.name) || /^S\d\.(scale|background)/.test(p.name))).toBe(false);
  });

  it("a one-sample, one-window fit is still written as the version 1 record it always was", () => {
    const one = starterModel(TEST_PRESETS, "xray");
    const m: WsModel = { ...one, data: [wsd("S1", "none", 0)] };
    expect(needsWorkspaceRecord(compile(m))).toBe(false);
  });
});
