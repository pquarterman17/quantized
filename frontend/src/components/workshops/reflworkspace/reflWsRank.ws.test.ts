// A saved fit is ranked the way it was RUN: its own workspace model through the compile step and the template a fit sends, so a
// data set's own scale, background, angle offset and broadening (and their wavelength), the second stack and the repeats go with it.
// The server refuses a name no channel uses and a channel naming a value that is not there: what is checked here is that every
// name a channel carries is a parameter of the request, for one film at several fields, a second domain, a repeat and an angle offset.

import { describe, expect, it } from "vitest";

import { applySetSharing } from "../../../lib/reflWsSetSharing";
import type { WsModel } from "../../../lib/reflWsModel";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import { compile } from "./reflWsCompile";
import { enableMixture } from "./reflWsMixtureOps";
import { makeModel, polarizedData } from "./modelPane.testkit";
import { rankFitFrom, rankTemplate } from "./reflWsRank";

const FIELDS = ["scale", "background", "theta_offset", "sample_broadening"] as const;

const fields = (n: number): WsModel => {
  const m = makeModel({ data: ["S1", "S2", "S3", "S4"].slice(0, n).map((sample) => ({ ...polarizedData[0], sample: sample as "S1" })), samples: ["S1", "S2", "S3", "S4"].slice(0, n).map((id, i) => ({ id: id as "S1", label: `${i + 1} T` })) });
  return m;
};
const sep = (m: WsModel, field: "scale" | "theta_offset"): WsModel => {
  const out = applySetSharing(m, field, { state: "separate" });
  if ("refused" in out) throw new Error(out.refused);
  return out;
};

function record(ws: WsModel): ReflFitRecord {
  const c = compile(ws);
  return {
    id: "1",
    seq: 1,
    request: { weighting: "dr", settings: {}, parameters: c.params, channels: c.channels.map((ch, i) => ({ datasetId: "d", rCol: 1, spin: "+", digest: String(i), sample: ch.stack ?? "S1" })) },
    model: { ws, layers: [], radiation: "neutron" },
    result: { parameters: c.params.map((p) => ({ name: p.name, value: Number(p.value) + 0.5 })) },
  } as unknown as ReflFitRecord;
}

function ask(ws: WsModel) {
  const r = record(ws);
  const t = rankTemplate(r);
  if (typeof t !== "object" || t === null) throw new Error(String(t));
  const built = r.request.channels.map(() => ({ channel: { q: [0.1], r: [1], dr: [0.1], resolution: 0.01 } }));
  return rankFitFrom(r, t, built as never);
}

/** Every value a channel names is a parameter of the request (what the server's validation needs). */
function namesExist(fit: ReturnType<typeof ask>): void {
  const have = new Set(fit.parameters.map((p) => p.name));
  for (const ch of fit.channels as unknown as Record<string, unknown>[]) for (const f of FIELDS) if (typeof ch[f] === "string") expect(have.has(ch[f] as string), `${f}: ${String(ch[f])}`).toBe(true);
}

describe("ranking a saved fit of several data sets", () => {
  it("one film at four fields with a scale of its own each: every channel names its own scale, in its own stack", () => {
    const fit = ask(sep(fields(4), "scale"));
    namesExist(fit);
    const ch = fit.channels as unknown as { scale?: string; stack?: string }[];
    expect(ch.map((c) => c.stack)).toEqual([undefined, "S2", "S3", "S4"]);
    expect(ch.slice(1).map((c) => c.scale)).toEqual(["S2.scale", "S3.scale", "S4.scale"]);
    expect(fit.parameters.filter((p) => /^S\d\.scale$/.test(p.name))).toHaveLength(3);
  });

  it("an angle offset in use: the channel names it and carries the wavelength flag the fit gave", () => {
    const ws = sep(fields(2), "theta_offset");
    const t = rankTemplate(record(ws));
    expect(typeof t === "object" && t !== null && t.channels?.some((c) => c.wavelength === true)).toBe(true);
    const fit = ask(ws);
    namesExist(fit);
    expect((fit.channels as unknown as { theta_offset?: string }[])[1].theta_offset).toBe("S2.theta_offset");
  });

  it("a second domain: its parameters stay in the request with the found values", () => {
    const fit = ask(enableMixture(sep(fields(2), "scale"), null, "domain"));
    namesExist(fit);
    expect((fit.channels as unknown as { scale?: string }[])[1].scale).toBe("S2.scale");
    expect(fit.parameters.some((p) => p.name.startsWith("B.") || p.name.startsWith("mix."))).toBe(true);
    expect(fit.parameters.every((p) => typeof p.value === "number")).toBe(true);
  });

  it("repeats and the found values: the block is sent, and every value is the found one", () => {
    const m = fields(2);
    const ws = { ...m, repeats: [{ id: "repeat-1", layerIds: [m.layers[1].id, m.layers[2].id], count: 5 }] };
    const fit = ask(ws);
    expect(fit.repeats).toHaveLength(1);
    const r = record(ws);
    const mine = fit.parameters.find((p) => p.name === "L1.thickness");
    expect(mine?.value).toBe(Number(compile(ws).params.find((p) => p.name === "L1.thickness")?.value) + 0.5);
    expect(r.result.parameters.length).toBeGreaterThan(0);
  });

  it("a record from before saved models that names values of other data sets is not ranked, with the reason", () => {
    const r = record(fields(2));
    const old = { ...r, model: { ...r.model, ws: undefined }, request: { ...r.request, parameters: [...r.request.parameters, { name: "S2.scale", value: 1 }] } } as unknown as ReflFitRecord;
    expect(rankTemplate(old)).toMatch(/older saved fit/);
  });
});
