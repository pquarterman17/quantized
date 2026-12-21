import { describe, expect, it } from "vitest";

import type { Dataset, SldPreset } from "../../../lib/types";
import { parseWorkspace, serializeWorkspace } from "../../../lib/workspace";
import { makeDataset, makeRecord } from "./reflFit.testkit";
import { buildChannel } from "./reflFitData";
import { channelDigest, recordsFor, withFitRecord, type ReflFitRecord } from "./reflFitRecord";
import { restoreSetup } from "./reflFitRestore";
import { mixtureRows } from "./reflMixture";

const PRESETS: SldPreset[] = [
  { name: "Air / Vacuum", formula: "", sldX: 0, sldN: 0, sldImag: 0, density: 0 },
  { name: "Nickel", formula: "Ni", sldX: 7.18e-5, sldN: 9.4e-6, sldImag: 5e-7, density: 8.9 },
  { name: "Silicon", formula: "Si", sldX: 2.007e-5, sldN: 2.073e-6, sldImag: 0, density: 2.33 },
];

function recordFor(d: Dataset, over: Partial<ReflFitRecord> = {}): ReflFitRecord {
  const rec = makeRecord(over, [d.id]);
  const ch = rec.request.channels[0];
  ch.digest = channelDigest(buildChannel(d.data, new Set(), ch, rec.request.settings, "dr", null, "").channel);
  return rec;
}

const SECOND = [
  { preset: "Air / Vacuum", thickness: 0, roughness: 0, sld: 0 },
  { preset: "Silicon", thickness: 0, roughness: 3, sld: 0 },
];

/** A mixture record: the second stack's rows are in the request as the fit sent them. */
function mixtureRecord(d: Dataset): ReflFitRecord {
  const base = recordFor(d);
  return {
    ...base,
    request: {
      ...base.request,
      parameters: [
        ...base.request.parameters,
        { name: "B.L1.sld", value: 2.007e-5, vary: false, min: 1e-5, max: 3e-5, tie: "L2.sld" },
        { name: "B.L1.roughness", value: 4, vary: true, min: 0, max: 9, tie: null },
        { name: "mix.fraction", value: 0.15, vary: true, min: 0.02, max: 0.6, tie: null },
      ],
    },
    model: { ...base.model, mixture: { layers: SECOND, fraction: 0.15 } },
  };
}

function reopen(d: Dataset, rec: ReflFitRecord): ReflFitRecord {
  const saved = withFitRecord([d], rec);
  const [reopened] = parseWorkspace(serializeWorkspace({ datasets: saved })).datasets;
  return recordsFor(reopened)[0];
}

describe("a mixture survives save, reopen and Restore fit setup", () => {
  const d = makeDataset("xrr");

  it("keeps the second stack, the fraction, its bounds and vary flag, and the row settings", () => {
    const back = reopen(d, mixtureRecord(d));
    expect(back.model.mixture).toEqual({ layers: SECOND, fraction: 0.15 });
    const setup = restoreSetup(back, [d], PRESETS);
    if (typeof setup === "string") throw new Error(setup);
    expect(setup.mixture?.layers).toEqual(SECOND);
    expect(setup.mixture?.fraction).toBe(0.15);
    const rows = mixtureRows(setup.mixture!, setup.layers.length, PRESETS, "xray", false);
    expect(rows.find((r) => r.name === "mix.fraction")).toMatchObject({ value: 0.15, vary: true, min: 0.02, max: 0.6 });
    expect(rows.find((r) => r.name === "B.L1.roughness")).toMatchObject({ vary: true, min: 0, max: 9 });
    expect(rows.find((r) => r.name === "B.L1.sld")?.tie).toBe("L2.sld");
  });

  it("an older record without a mixture loads unchanged and restores with the option off", () => {
    const old = recordFor(d);
    expect("mixture" in old.model).toBe(false);
    const back = reopen(d, old);
    expect(back.model.mixture).toBeUndefined();
    expect(back.model.layers).toEqual(old.model.layers);
    const setup = restoreSetup(back, [d], PRESETS);
    if (typeof setup === "string") throw new Error(setup);
    expect(setup.mixture).toBeNull();
  });

  it("an unreadable second stack costs the record its mixture only", () => {
    const rec = mixtureRecord(d);
    rec.model = { ...rec.model, mixture: { layers: [SECOND[0]], fraction: 0.15 } }; // one layer
    const back = reopen(d, rec);
    expect(back).toBeTruthy();
    expect(back.model.mixture).toBeUndefined();
  });
});
