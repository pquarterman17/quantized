import { describe, expect, it } from "vitest";

import type { WsModel } from "../../../lib/reflWsModel";
import type { StackSeed } from "../../../store/workshopFlags";
import type { ChannelBinding } from "../reflectivity/reflFitData";
import {
  buildParamRows,
  resolveLayer,
  toRequestParams,
  type FitGlobals,
  type ParamOverrides,
} from "../reflectivity/reflFitModel";
import { gradedSpecs } from "../reflectivity/reflGraded";
import { followTies, mixtureRows, startLayers, type MixtureModel } from "../reflectivity/reflMixture";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { stackToModelLayers } from "../reflectivity/reflStackSeed";
import { parseSlabs } from "../reflectivity/reflSlabsImport";
import type { ModelLayer, Radiation } from "../reflectivity/reflModelTypes";
import { attachStacks, compile, resolveWireName } from "./reflWsCompile";
import { fromLegacy, fromSlabsText, fromStackSeed, withSldLayer } from "./reflWsFromLegacy";

const BIND: ChannelBinding = { datasetId: "d", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: "none" };
const PNR: ChannelBinding[] = [{ ...BIND, spin: "+" }, { ...BIND, spin: "-" }];

const DEFAULT: ModelLayer[] = [
  { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
  { preset: "Nickel", thickness: 200, roughness: 5, sld: 0 },
  { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
];
const STACK: StackSeed = {
  label: "stack",
  stack: [
    { name: "a", thicknessA: 120, sld: { xray: 4e-5, neutron: 2e-6, xrayAbs: 1e-6 } },
    { name: "b", thicknessA: 40, sld: { xray: null, neutron: null, xrayAbs: null } },
    { name: "sub", thicknessA: null, sld: { xray: 2e-5, neutron: 2e-6, xrayAbs: 0 } },
  ],
};
const SLABS = [
  "# thickness (A) interface (A) rho (1e-6/A^2) irho (1e-6/A^2) rhoM (1e-6/A^2) theta (degrees)",
  "0 30 2.069 0 0 270",
  "60 3.4 3.49 0 0 270",
  "100 1.1 3.9 0.01 -0.5 270",
  "0 0 0 0 0 270",
].join("\n");
const slabLayers = (): ModelLayer[] => {
  const r = parseSlabs(SLABS);
  if ("error" in r) throw new Error(r.error);
  return r.layers;
};
const GRADED: ModelLayer[] = [
  DEFAULT[0],
  { preset: "", thickness: 150, roughness: 4, sld: 0, graded: { knots: [2e-6, 4e-6, 6e-6], method: "pchip", isld: [0, 1e-7, 2e-7] } },
  DEFAULT[2],
];

interface Case {
  name: string;
  layers: ModelLayer[];
  radiation: Radiation;
  channels?: ChannelBinding[];
  globals?: FitGlobals;
  overrides?: ParamOverrides;
  mixture?: MixtureModel;
}

const CASES: Case[] = [
  { name: "default stack, x-ray", layers: DEFAULT, radiation: "xray", channels: [BIND] },
  { name: "default stack, neutron, PNR channels", layers: DEFAULT, radiation: "neutron", channels: PNR },
  { name: "film-stack seed with a pending SLD", layers: stackToModelLayers(STACK, "xray"), radiation: "xray", channels: [BIND] },
  { name: "refl1d slabs, polarised", layers: slabLayers(), radiation: "neutron", channels: PNR },
  { name: "graded layer", layers: GRADED, radiation: "neutron", channels: [BIND] },
  {
    name: "graded layer with knot settings",
    layers: GRADED,
    radiation: "neutron",
    channels: [BIND],
    overrides: {
      layerCount: 3,
      byName: {
        "L1.knot1.sld": { vary: true, min: 1e-6, max: 9e-6 },
        "L1.knot2.isld": { vary: true },
        "L1.thickness": { vary: true, min: 100, max: 220 },
      },
    },
  },
  {
    name: "vary, bounds and ties",
    layers: DEFAULT,
    radiation: "xray",
    channels: [BIND],
    globals: { scale: 0.9, background: 1e-7 },
    overrides: {
      layerCount: 3,
      byName: {
        "L1.thickness": { vary: true, min: 150, max: 250 },
        "L1.roughness": { vary: false },
        "L2.roughness": { tie: "L1.roughness", vary: true },
        "L2.sld": { tie: "L9.sld" },
        scale: { vary: true },
        background: { vary: false, min: 0, max: 1e-3 },
      },
    },
  },
  {
    name: "stale overrides (other layer count) are ignored",
    layers: DEFAULT,
    radiation: "xray",
    channels: [BIND],
    overrides: { layerCount: 4, byName: { "L1.thickness": { vary: true } } },
  },
  {
    name: "second stack with default ties",
    layers: DEFAULT,
    radiation: "xray",
    channels: [BIND],
    mixture: { layers: startLayers(DEFAULT, "bare").map((l, i) => (i === 1 ? { ...l, preset: "Silicon Oxide", thickness: 10 } : l)), fraction: 0.3, overrides: {} },
  },
  {
    name: "second stack copy, untied substrate, own bounds",
    layers: DEFAULT,
    radiation: "xray",
    channels: [BIND],
    mixture: {
      layers: startLayers(DEFAULT, "copy"),
      fraction: 0.5,
      overrides: { "B.L2.sld": { tie: "" }, "B.L1.thickness": { vary: true, min: 10, max: 400 }, "mix.fraction": { min: 0.1 } },
    },
  },
];

function legacyParams(c: Case) {
  const resolved = c.layers.map((l) => resolveLayer(l, TEST_PRESETS, c.radiation));
  const withMsld = (c.channels ?? []).some((ch) => ch.spin !== "none");
  const globals = c.globals ?? { scale: 1, background: 0 };
  const overrides = c.overrides ?? { layerCount: c.layers.length, byName: {} };
  const rows = [
    ...buildParamRows(resolved, overrides, globals, withMsld),
    ...(c.mixture ? followTies(mixtureRows(c.mixture, c.layers.length, TEST_PRESETS, c.radiation, withMsld)) : []),
  ];
  return toRequestParams(rows);
}

const modelOf = (c: Case): WsModel =>
  fromLegacy({ layers: c.layers, presets: TEST_PRESETS, radiation: c.radiation, channels: c.channels, globals: c.globals, overrides: c.overrides, mixture: c.mixture });

describe("compile(fromLegacy(layers)) equals what the layer-model panel sends", () => {
  for (const c of CASES) {
    it(c.name, () => {
      const out = compile(modelOf(c));
      const seededBlock = c.layers.some((l) => l.sldPending);
      expect(out.problems.length > 0).toBe(seededBlock);
      expect(out.params).toEqual(legacyParams(c));
      // No `expr` key at all on a plain row: the request is unchanged for a one-sample model.
      for (const p of out.params) expect("expr" in p).toBe(false);
      expect(out.graded).toEqual(gradedSpecs(c.layers));
      expect(out.channels.map((ch) => ch.stack)).toEqual((c.channels ?? []).map(() => null));
      expect(out.layers).toEqual(
        c.layers.map((l) => {
          const r = resolveLayer(l, TEST_PRESETS, c.radiation);
          return [r.thickness, r.sld, r.isld, r.roughness];
        }),
      );
    });
  }

  it("the other entry paths build the same rows as their ModelLayer lists", () => {
    const seed = fromStackSeed(STACK, "neutron", TEST_PRESETS);
    expect(compile(seed).params).toEqual(
      legacyParams({ name: "", layers: stackToModelLayers(STACK, "neutron"), radiation: "neutron" }),
    );
    const slabs = fromSlabsText(SLABS, "neutron", TEST_PRESETS);
    if ("error" in slabs) throw new Error(slabs.error);
    expect(compile(slabs.model).params).toEqual(legacyParams({ name: "", layers: slabLayers(), radiation: "neutron" }));
    const withSld = withSldLayer(modelOf(CASES[0]), 3e-6);
    expect(withSld.layers.map((l) => l.id)).toHaveLength(new Set(withSld.layers.map((l) => l.id)).size);
    expect(compile(withSld).layers[2]).toEqual([50, 3e-6, 0, 3]);
  });
});

describe("samples and constraints", () => {
  const two = (): WsModel => {
    const m = modelOf(CASES[0]);
    return {
      ...m,
      samples: [...m.samples, { id: "S2", label: "Sample 2" }],
      data: [...m.data, { channel: BIND, sample: "S2" }],
    };
  };
  const p = (value: number) => ({ value, vary: false, min: null, max: null });

  it("sends only overridden cells, with wire names, and the channel's stack", () => {
    const m = two();
    const layers = m.layers.map((l, i) => (i === 1 ? { ...l, perSample: { S2: { thickness: { ...p(230), vary: true } } } } : l));
    const out = compile({ ...m, layers });
    const s2 = out.params.filter((x) => x.name.startsWith("S2."));
    expect(s2.map((x) => x.name)).toEqual(["S2.L1.thickness"]);
    expect(s2[0]).toMatchObject({ value: 230, vary: true, min: 115, max: 345, tie: null });
    expect(out.channels.map((c) => c.stack)).toEqual([null, "S2"]);
    expect(out.problems).toEqual([]);
    expect(attachStacks([{ q: 1 }, { q: 2 }], out.channels)).toEqual([{ q: 1 }, { q: 2, stack: "S2" }]);
  });

  it("overrides of a sample that has no data are not sent", () => {
    const m = modelOf(CASES[0]);
    const layers = m.layers.map((l, i) => (i === 1 ? { ...l, perSample: { S2: { thickness: p(230) } } } : l));
    const out = compile({ ...m, samples: [...m.samples, { id: "S2", label: "x" }], layers });
    expect(out.params.some((x) => x.name.startsWith("S2."))).toBe(false);
  });

  it("friendly names resolve; a sum constraint becomes an expression row", () => {
    const m = modelOf({ ...CASES[0], layers: [...DEFAULT.slice(0, 2), { ...DEFAULT[1], preset: "Cobalt", thickness: 100 }, DEFAULT[2]] });
    const out = compile({ ...m, constraints: [{ id: "c", target: "Cobalt.thickness", expr: "300 - Nickel.thickness" }] });
    expect(out.problems).toEqual([]);
    const row = out.params.find((x) => x.name === "L2.thickness");
    expect(row).toMatchObject({ expr: "300 - L1.thickness", vary: false, tie: null, min: null, max: null, value: 100 });
  });

  it("a plain tie goes out as a tie, not an expression", () => {
    const m = modelOf(CASES[0]);
    const out = compile({ ...m, constraints: [{ id: "c", target: "L2.roughness", expr: "L1.roughness" }] });
    expect(out.params.find((x) => x.name === "L2.roughness")).toMatchObject({ tie: "L1.roughness" });
    expect("expr" in (out.params.find((x) => x.name === "L2.roughness") as object)).toBe(false);
  });

  it("a per-sample constraint target creates its cell", () => {
    const m = two();
    const out = compile({ ...m, constraints: [{ id: "c", target: "Nickel.thickness[@S2]", expr: "Nickel.thickness*1.1" }] });
    expect(out.params.find((x) => x.name === "S2.L1.thickness")).toMatchObject({ expr: "L1.thickness*1.1", value: 220.00000000000003 });
  });

  it("an ambiguous layer name fails with a plain message", () => {
    const m = modelOf({ ...CASES[0], layers: [DEFAULT[0], DEFAULT[1], DEFAULT[1], DEFAULT[2]] });
    const r = resolveWireName(m, "Nickel.thickness");
    expect("error" in r && r.error).toMatch(/Nickel.*layers 1 and 2/);
    const out = compile({ ...m, constraints: [{ id: "c", target: "L3.roughness", expr: "Nickel.thickness" }] });
    expect(out.problems[0]).toMatch(/layers 1 and 2/);
  });

  it("reports unknown names, cycles and a missing sample; a mixture with several samples is no longer refused", () => {
    const m = modelOf(CASES[0]);
    const bad = (target: string, expr: string) => compile({ ...m, constraints: [{ id: "c", target, expr }] }).problems.join(" | ");
    expect(bad("L1.thickness", "Zinc.thickness")).toMatch(/no layer is called "Zinc"/);
    expect(bad("L1.thickness", "foo")).toMatch(/not a parameter/);
    expect(bad("L1.thickness", "L1.thickness+1")).toMatch(/depend on each other/);
    expect(bad("L1.thickness", "L2.roughness[@S3]")).toMatch(/S3 does not exist/);
    expect(bad("L1.thickness", "1/0")).toMatch(/division by zero/);
    expect(bad("L0.thickness", "5")).toMatch(/not a value/);
    const mixed = compile({ ...two(), mixture: { layers: DEFAULT.map((_, i) => modelOf(CASES[0]).layers[i]), fraction: p(0.5) } });
    expect(mixed.problems.join()).not.toMatch(/mixture of two stacks cannot/i);
  });
});
