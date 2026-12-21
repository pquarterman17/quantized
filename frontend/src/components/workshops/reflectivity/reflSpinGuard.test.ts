import { describe, expect, it } from "vitest";
import { buildChannel, defaultChannels, DEFAULT_SETTINGS } from "./reflFitData";
import { declaredSpin, spinRefusal } from "./reflSpinGuard";
import type { DataStruct, Dataset } from "../../../lib/types";

const data = (labels: string[], metadata: Record<string, unknown>): DataStruct =>
  ({
    time: [0.01, 0.02, 0.03],
    values: [labels.map(() => 1), labels.map(() => 0.5), labels.map(() => 0.2)],
    labels,
    units: labels.map(() => ""),
    metadata,
  }) as unknown as DataStruct;

describe("declaredSpin", () => {
  it("reads the label first, then the dataset", () => {
    expect(declaredSpin({}, "R++")).toBe("+");
    expect(declaredSpin({}, "R po")).toBe("+");
    expect(declaredSpin({}, "R mo")).toBe("-");
    expect(declaredSpin({}, "counts per incident count +-")).toBe("flip");
    expect(declaredSpin({}, "Rmp")).toBe("flip");
    expect(declaredSpin({ polarization: "--" }, "R")).toBe("-");
    expect(declaredSpin({ polarization: "spin flip" }, "R")).toBe("flip");
    expect(declaredSpin({ polarization: ["++", "--"] }, "R")).toBeNull();
    expect(declaredSpin({}, "Temp")).toBeNull();
  });
});

describe("a refl1d cross-section file binds its own spin", () => {
  const mk = (pol: string): Dataset =>
    ({
      id: "d", name: "f", data: data(["dQ", "R", "dR", "theory"], { polarization: pol }),
      errorRoles: [{ channel: 2, target: 1, axis: "y", side: "both" }],
    }) as unknown as Dataset;
  it("datA (--) and datD (++) get spin - and +", () => {
    expect(defaultChannels(mk("--"))[0].spin).toBe("-");
    expect(defaultChannels(mk("++"))[0].spin).toBe("+");
  });
  it("a spin-flip file is refused at build time, with a plain message", () => {
    const ch = defaultChannels(mk("spin flip"))[0];
    expect(() => buildChannel(mk("spin flip").data, new Set(), ch, DEFAULT_SETTINGS, "dr", null, "f")).toThrow(/spin-flip/);
  });
  it("a spin that contradicts the file is refused", () => {
    expect(spinRefusal({ polarization: "--" }, "R", "+", "f")).toMatch(/spin -/);
    expect(spinRefusal({ polarization: "--" }, "R", "-", "f")).toBeNull();
    expect(spinRefusal({}, "Intensity", "none", "f")).toBeNull();
  });
});
