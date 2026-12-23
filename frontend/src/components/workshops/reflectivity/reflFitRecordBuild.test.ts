import { describe, expect, it } from "vitest";

import { compile } from "../reflworkspace/reflWsCompile";
import { fromLegacy, fromRecord } from "../reflworkspace/reflWsFromLegacy";
import { patchLayerParam } from "../../../lib/reflWsLayerOps";
import { startDomain } from "../../../lib/reflWsDomain";
import type { WsModel } from "../../../lib/reflWsModel";
import { fitResponse, makeDataset, makeRecord, TEST_PRESETS } from "./reflFit.testkit";
import { decodeRecord, decodeRecordUpTo, encodeRecord, recordsFor, withFitRecord, type ReflFitRecord } from "./reflFitRecord";
import { buildFitRecord, needsWorkspaceRecord, type RecordParts } from "./reflFitRecordBuild";
import { savedResult } from "./reflFitRecord";

const BIND = { datasetId: "xrr", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: "none" as const };
const LAYERS = makeRecord().model.layers;

const one = (): WsModel => fromLegacy({ layers: LAYERS, presets: TEST_PRESETS, radiation: "xray", channels: [BIND] });
const withTie = (m: WsModel): WsModel => ({ ...m, constraints: [{ id: "t", target: "L2.roughness", expr: "L1.roughness" }] });
const twoSamples = (m: WsModel): WsModel => ({
  ...patchLayerParam(m, m.layers[1].id, "thickness", { value: 230, vary: true, min: 100, max: 300 }, "S2"),
  samples: [...m.samples, { id: "S2", label: "Sample 2" }],
  data: [...m.data, { channel: BIND, sample: "S2" }],
});
const sumConstraint = (m: WsModel): WsModel => ({ ...m, constraints: [{ id: "s", target: "L1.thickness", expr: "300 - 1" }] });

function parts(model: WsModel): RecordParts {
  const compiled = compile(model);
  const res = fitResponse();
  const saved = makeRecord({}, compiled.channels.map(() => "xrr")).request.channels.map((c) => ({ ...c, spin: "none" as const }));
  return {
    id: "rfit-abc-1",
    seq: 1,
    fittedAt: "2026-09-24T10:00:00.000Z",
    parameters: compiled.params,
    channels: saved,
    settings: makeRecord().request.settings,
    weighting: "dr",
    graded: [],
    layers: LAYERS,
    radiation: "xray",
    result: savedResult(res),
    curves: { channels: [], sld: [] },
    workspace: { model, compiled },
  };
}

describe("which version is written", () => {
  it("one sample and no expression, with or without a plain tie: version 1", () => {
    expect(needsWorkspaceRecord(compile(one()))).toBe(false);
    expect(needsWorkspaceRecord(compile(withTie(one())))).toBe(false);
    expect(buildFitRecord(parts(withTie(one()))).version).toBe(1);
  });
  it("a second sample or an expression: version 2", () => {
    expect(needsWorkspaceRecord(compile(twoSamples(one())))).toBe(true);
    expect(needsWorkspaceRecord(compile(sumConstraint(one())))).toBe(true);
    expect(buildFitRecord(parts(sumConstraint(one()))).version).toBe(2);
  });

  it("a magnetic domain: version 2, and it reopens as a domain, not as an ordinary second stack", () => {
    const model = startDomain(one());
    const p = parts(model);
    const rec = buildFitRecord({ ...p, mixture: { layers: LAYERS, fraction: 0.25 } });
    expect(rec.version).toBe(2);
    const back = decodeRecord(JSON.parse(JSON.stringify(encodeRecord(rec))));
    expect(back?.model.ws?.mixture).toMatchObject({ domain: true });
    expect(back?.model.ws?.constraints).toEqual(model.constraints);
  });

  it("a version 1 record is byte-identical to what the fit wrote before the workspace existed", () => {
    const p = parts(withTie(one()));
    const rec = buildFitRecord(p);
    const before = {
      version: 1,
      id: p.id,
      seq: p.seq,
      fittedAt: p.fittedAt,
      request: {
        parameters: compile(withTie(one())).params.map((r) => ({ name: r.name, value: r.value, vary: r.vary, min: r.min, max: r.max, tie: r.tie })),
        channels: p.channels,
        settings: p.settings,
        weighting: p.weighting,
      },
      model: { layers: p.layers, radiation: p.radiation },
      result: p.result,
      curves: p.curves,
    };
    expect(JSON.stringify(rec)).toBe(JSON.stringify(before));
    expect(JSON.stringify(encodeRecord(rec))).not.toMatch(/"ws"|"sample"|"expr"/);
  });
});

describe("version 2 round trip, and a release that only reads version 1", () => {
  const build = (): ReflFitRecord => buildFitRecord(parts(sumConstraint(twoSamples(one()))));

  it("keeps no note of the file the starting scale came from", () => {
    const m = sumConstraint(one());
    const rec = buildFitRecord(parts({ ...m, globals: { ...m.globals, scaleSource: "file" } }));
    expect(rec.model.ws?.globals).toEqual({ scale: m.globals.scale, background: m.globals.background });
  });

  it("round-trips through the stored form with its model, samples and expression", () => {
    const rec = build();
    const back = decodeRecord(JSON.parse(JSON.stringify(encodeRecord(rec))));
    expect(back).not.toBeNull();
    expect(back?.version).toBe(2);
    expect(back?.model.ws).toEqual(rec.model.ws);
    expect(back?.request.channels.map((c) => c.sample)).toEqual(["S1", "S2"]);
    const expr = back?.request.parameters.find((p) => p.name === "L1.thickness");
    expect(expr).toMatchObject({ expr: "300 - 1", min: null, max: null, vary: false });
  });

  it("a decoder that only knows version 1 skips it, and v1 still round-trips", () => {
    const stored = JSON.parse(JSON.stringify(encodeRecord(build())));
    expect(decodeRecordUpTo(stored, 1)).toBeNull();
    // What a release with `version !== 1 -> null` does to the same JSON:
    expect(stored.version).toBe(2);
    const v1 = makeRecord();
    const again = decodeRecordUpTo(JSON.parse(JSON.stringify(encodeRecord(v1))), 1);
    expect(again).toEqual(decodeRecord(JSON.parse(JSON.stringify(encodeRecord(v1)))));
    expect(again?.id).toBe(v1.id);
    expect(again?.version).toBe(1);
  });

  it("skips a version 2 record without a readable model or with the wrong number of data sets", () => {
    const stored = JSON.parse(JSON.stringify(encodeRecord(build())));
    expect(decodeRecord({ ...stored, model: { ...stored.model, ws: undefined } })).toBeNull();
    expect(decodeRecord({ ...stored, model: { ...stored.model, ws: { ...stored.model.ws, data: [] } } })).toBeNull();
    expect(decodeRecord({ ...stored, version: 3 })).toBeNull();
  });

  it("a mixed history keeps v1 records and a v1-only reader sees only those", () => {
    const ds = makeDataset("xrr");
    const v2 = { ...build(), id: "rfit-v2" };
    const withBoth = withFitRecord(withFitRecord([ds], makeRecord()), v2);
    const stored = withBoth[0].reflFits as unknown[];
    expect(recordsFor(withBoth[0]).map((r) => r.id)).toEqual(["rfit-v2", "rfit-abc-1"]);
    expect(stored.map((r) => decodeRecordUpTo(r, 1)?.id ?? null)).toEqual([null, "rfit-abc-1"]);
  });
});

describe("fromRecord", () => {
  const ds = makeDataset("xrr");
  it("a version 1 record rebuilds the way Restore fit setup does", () => {
    const r = fromRecord(makeRecord(), [ds], TEST_PRESETS);
    if (typeof r === "string") throw new Error(r);
    expect(r.model.samples).toHaveLength(1);
    expect(r.model.layers).toHaveLength(3);
    expect(r.model.constraints).toEqual([{ id: "tie:L2.roughness", target: "L2.roughness", expr: "L1.roughness" }]);
    expect(r.model.layers[1].thickness).toMatchObject({ value: 200, vary: true, min: 100, max: 300 });
    expect(compile(r.model).params.find((p) => p.name === "L2.roughness")?.tie).toBe("L1.roughness");
  });

  it("a version 2 record returns its own model, re-bound to the live data", () => {
    const rec = decodeRecord(JSON.parse(JSON.stringify(encodeRecord(buildFitRecord(parts(sumConstraint(twoSamples(one()))))))));
    const r = fromRecord(rec as ReflFitRecord, [ds], TEST_PRESETS);
    if (typeof r === "string") throw new Error(r);
    expect(r.model.samples.map((s) => s.id)).toEqual(["S1", "S2"]);
    expect(r.model.data.map((d) => d.sample)).toEqual(["S1", "S2"]);
    expect(r.model.constraints).toHaveLength(1);
  });

  it("says why when no channel can be restored", () => {
    expect(typeof fromRecord(makeRecord(), [], TEST_PRESETS)).toBe("string");
  });
});

describe("a magnetic domain fitted with two data sets", () => {
  it("is written as a workspace record and read back with its data sets' own cells", () => {
    let model = startDomain(twoSamples(one()));
    model = { ...model, samples: model.samples.map((s) => (s.id === "S2" ? { ...s, mix: { moment_scale: { value: 0.4, vary: true, min: -1, max: 1 } } } : s)) };
    const p = parts(model);
    const rec = buildFitRecord({ ...p, mixture: { layers: LAYERS, fraction: 0.25 } });
    const back = decodeRecord(JSON.parse(JSON.stringify(encodeRecord(rec))));
    expect(back).not.toBeNull();
    expect(back?.model.ws?.samples[1].mix?.moment_scale?.value).toBe(0.4);
  });
});

