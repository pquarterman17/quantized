import { describe, expect, it } from "vitest";
import { buildChannel, defaultChannels, DEFAULT_SETTINGS } from "./reflFitData";
import { declaredSpin, spinFlipCurves, spinRefusal } from "./reflSpinGuard";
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
    expect(declaredSpin({}, "counts per incident count +-")).toBe("+-");
    expect(declaredSpin({}, "R-+")).toBe("-+");
    expect(declaredSpin({}, "Rmp")).toBe("flip"); // the two sources name the flip in opposite order
    expect(declaredSpin({ polarization: "--" }, "R")).toBe("-");
    expect(declaredSpin({ polarization: "spin flip" }, "R")).toBe("flip");
    expect(declaredSpin({ polarization: "+-" }, "R")).toBe("+-");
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
  it("a spin-flip file of unstated order is not bound, and is refused as unpolarised, with a plain message", () => {
    const ch = defaultChannels(mk("spin flip"))[0];
    expect(ch.spin).toBe("none");
    expect(() => buildChannel(mk("spin flip").data, new Set(), ch, DEFAULT_SETTINGS, "dr", null, "f")).toThrow(/spin-flip curve.*\+- or -\+/);
  });
  it("a spin-flip file takes either flip once the user names it, and a stated one binds itself", () => {
    const flip = mk("spin flip");
    for (const spin of ["+-", "-+"] as const) {
      const ch = { ...defaultChannels(flip)[0], spin };
      expect(() => buildChannel(flip.data, new Set(), ch, DEFAULT_SETTINGS, "dr", null, "f")).not.toThrow();
    }
    expect(defaultChannels(mk("+-"))[0].spin).toBe("+-");
    expect(spinRefusal({ polarization: "+-" }, "R", "-+", "f")).toMatch(/spin \+-/);
  });
  it("a four cross-section pnr file binds all four channels", () => {
    const labels = ["R++", "dR++", "R+-", "dR+-", "R-+", "dR-+", "R--", "dR--"];
    const ds = {
      id: "p", name: "f", data: data(labels, { polarization: ["++", "+-", "-+", "--"] }),
      errorRoles: [0, 2, 4, 6].map((t) => ({ channel: t + 1, target: t, axis: "y", side: "both" })),
    } as unknown as Dataset;
    expect(defaultChannels(ds).map((c) => c.spin)).toEqual(["+", "+-", "-+", "-"]);
  });
  it("a spin that contradicts the file is refused", () => {
    expect(spinRefusal({ polarization: "--" }, "R", "+", "f")).toMatch(/spin -/);
    expect(spinRefusal({ polarization: "--" }, "R", "-", "f")).toBeNull();
    expect(spinRefusal({}, "Intensity", "none", "f")).toBeNull();
  });
});

describe("spinFlipCurves names what is left unbound", () => {
  it("only a flip curve whose order the file does not state; not dR, T or theory", () => {
    const four = ["counts per incident count ++", "uncertainty ++", "counts per incident count +-", "uncertainty +-",
      "counts per incident count -+", "uncertainty -+", "counts per incident count --", "resolution"];
    expect(spinFlipCurves({ polarization: ["++", "+-", "-+", "--"] }, four)).toEqual([]);
    expect(spinFlipCurves({}, ["dQ", "R+-", "dR+-", "R-+", "dR-+", "T+-", "T-+"])).toEqual([]);
    expect(spinFlipCurves({}, ["dQ", "Rpm", "dRpm", "Rmp"])).toEqual(["Rpm", "Rmp"]);
    expect(spinFlipCurves({ polarization: "spin flip" }, ["dQ", "R", "dR", "theory", "fresnel"])).toEqual(["R"]);
    expect(spinFlipCurves({}, ["dQ", "R++", "dR++", "R--", "dR--", "SA"])).toEqual([]);
  });
});
