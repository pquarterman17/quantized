import { describe, expect, it } from "vitest";

import type { ReflMapDetails } from "../../../lib/api/reflMap";
import type { DataStruct } from "../../../lib/types";
import { checkReport } from "./reflMapChecks";
import { mapFrames, nearest, ticks } from "./mapFrames";
import { DEFAULT_FORM, dragEdge, geometry, restoreForm, savedCurve, toOptions, withSmallestError, formProblem } from "./reflMapModel";

const BAND = { half_width_deg: 0.05, gap_deg: 0.026, window_deg: 0.1, channel_deg: 0.013 };

const curve: DataStruct = {
  time: [0.02, 0.03],
  values: [[1000, 0.01, 1e-4, 0.1], [2, 0.5, 1e-4, 0.2]],
  labels: ["R", "dR", "dQ", "Theta"],
  units: ["cps", "cps", "Å⁻¹", "deg"],
  metadata: { error_roles: [{ channel: 1, target: 0, axis: "y", side: "both" }, { channel: 2, target: -1, axis: "x", side: "both" }] },
};

describe("settings sent", () => {
  it("sends nothing for a blank form", () => {
    expect(toOptions(DEFAULT_FORM)).toEqual({});
  });

  it("converts the dead time to seconds and applies the offset only when ticked", () => {
    expect(toOptions({ ...DEFAULT_FORM, deadTime: "0.5", applyOffset: true, band: "0.07", directBeam: "2e6" })).toEqual({
      deadTime: 0.5e-6, useEstimatedOffset: true, bandHalfWidth: 0.07, incidentRate: 2e6,
    });
  });

  it("holds the footprint back until both lengths are typed", () => {
    expect(toOptions({ ...DEFAULT_FORM, footprint: true, beamWidth: "0.1" })).toEqual({});
    expect(toOptions({ ...DEFAULT_FORM, footprint: true, beamWidth: "0.1", sampleLength: "10" })).toMatchObject({ footprint: true, beamWidth: 0.1, sampleLength: 10 });
  });

  it("ignores text that is not a positive number", () => {
    expect(toOptions({ ...DEFAULT_FORM, band: "-", window: "0", gap: "-1", wavelength: "abc" })).toEqual({});
  });

  it("restores a recorded form and drops what does not fit", () => {
    expect(restoreForm({ band: "0.07", footprint: "yes", extra: 1 })).toEqual({ ...DEFAULT_FORM, band: "0.07" });
    expect(restoreForm(undefined)).toEqual(DEFAULT_FORM);
  });
});

describe("band and windows", () => {
  it("draws what was typed, and lets the automatic window follow the band", () => {
    expect(geometry(DEFAULT_FORM, BAND)).toEqual({ half: 0.05, gap: 0.026, win: 0.104 });
    expect(geometry({ ...DEFAULT_FORM, band: "0.2" }, BAND).win).toBeCloseTo(0.4);
  });

  it("turns a dragged edge into its setting", () => {
    const g = { half: 0.05, gap: 0.02, win: 0.1 };
    expect(dragEdge("half", -0.08, g, 0.013)).toEqual({ band: "0.08" });
    expect(dragEdge("gap", 0.09, g, 0.013)).toEqual({ gap: "0.04" });
    expect(dragEdge("gap", 0.01, g, 0.013)).toEqual({ gap: "0" });
    expect(dragEdge("win", 0.3, g, 0.013)).toEqual({ window: "0.23" });
    expect(dragEdge("win", 0.07, g, 0.013)).toEqual({ window: "0.052" }); // never under four channels
  });
});

describe("smallest error", () => {
  it("is off by default and never lowers an error", () => {
    expect(withSmallestError(curve, "")).toBe(curve);
    const out = withSmallestError(curve, "1");
    expect(out.values.map((r) => r[1])).toEqual([10, 0.5]);
    expect(curve.values[0][1]).toBe(0.01);
  });
});

describe("the saved curve", () => {
  it("records the map and the settings and carries the error columns", () => {
    const s = savedCurve(curve, "film.xrdml", { ...DEFAULT_FORM, minError: "1" }, null);
    expect(s.name).toBe("film reflectivity");
    expect(savedCurve(curve, "Pt 1.5 nm", DEFAULT_FORM, null).name).toBe("Pt 1.5 nm reflectivity"); // a decimal is no extension
    expect(s.data.values[0][1]).toBe(10);
    expect(s.data.metadata["refl_map"]).toMatchObject({ map: "film.xrdml", form: { minError: "1" } });
    expect(s.errorRoles).toHaveLength(2);
    expect(s.patch).toBeUndefined();
  });

  it("keeps a visible mark when it must not be used", () => {
    const s = savedCurve(curve, "film.xrdml", DEFAULT_FORM, ["A bad channel sits on the beam"]);
    expect(s.name).toBe("film reflectivity (do not use)");
    expect(s.patch).toEqual({ notes: "Do not use this curve. A bad channel sits on the beam.", tags: ["do not use"] });
  });
});

const details = (checks: NonNullable<ReflMapDetails["checks"]>["checks"], verdict: "ok" | "check" | "fail", flags: string[] = []): ReflMapDetails => ({
  ridge: { offset_deg: 0.03, theta_offset_deg: 0.015, theta_offset_err_deg: 0.0001 },
  band: BAND,
  resolution: { source: "ridge", sigma_theta_deg: 0.009 },
  angles: [{ omega: 0.1, included: true, reason: null, flags, centre: 0.03 }],
  checks: { verdict, checks },
  normalized: false,
});

describe("check wording", () => {
  it("says Looks right when nothing is wrong", () => {
    const r = checkReport(details([{ id: "channels", status: "ok", value: { channels: [] } }], "ok"), { deadTime: false, footprint: true, intensityTag: "counts" });
    expect(r?.headline).toBe("Looks right");
  });

  it("says plainly that a high count rate needs the dead time", () => {
    const r = checkReport(details([{ id: "count_rate", status: "warn", value: { max_channel_rate: 4e5 } }], "check"), { deadTime: false, footprint: true, intensityTag: "counts" });
    expect(r?.headline).toBe("Check 1 thing");
    expect(r?.lines[0].text).toBe("High count rate and no dead time given");
    expect(r?.lines[0].hover).toContain("400,000 per second");
  });

  it("states a modest rate as a neutral line, never as no concern", () => {
    const d = details([{ id: "count_rate", status: "ok", value: { max_channel_rate: 17_200 } }], "ok");
    const r = checkReport(d, { deadTime: false, footprint: false, intensityTag: "counts" });
    expect(r?.headline).toBe("Looks right");
    expect(r?.lines.map((l) => [l.status, l.text])).toEqual([["note", "Brightest channel 17,000 counts/s, dead time not given"], ["note", "No footprint correction"]]);
    expect(r?.lines[0].hover).toContain("lose 1.7 %");
    expect(checkReport(d, { deadTime: true, footprint: true, intensityTag: "counts" })?.lines[0].text).toBe("Counts corrected for dead time");
  });

  it("puts failures first and counts every problem", () => {
    const r = checkReport(details([
      { id: "direct_beam", status: "ok", value: null },
      { id: "width_constant", status: "warn", value: { relative_change_over_range: 0.4 } },
      { id: "channels", status: "fail", value: { channels: [{ channel: 52, kind: "dead" }], missing_share: 0.3 } },
    ], "fail", ["footprint_varies"]), { deadTime: true, footprint: true, intensityTag: "counts" });
    expect(r?.headline).toBe("Do not use");
    expect(r?.lines.map((l) => l.status)).toEqual(["fail", "warn", "warn", "ok"]);
    expect(r?.lines[0].hover).toContain("52 dead");
  });

  it("says the angle offset may be off by more than its error, and why", () => {
    const report = (value: Record<string, boolean>) =>
      checkReport(details([{ id: "angle_offset", status: "warn", value }], "check"), { deadTime: false, footprint: true, intensityTag: "" })?.lines[0];
    expect(report({ lopsided: true, bent: false })?.text).toBe("The angle offset may be off by more than its error");
    expect(report({ lopsided: true, bent: false })?.hover).toContain("lopsided");
    expect(report({ lopsided: false, bent: true })?.hover).toContain("bent sample");
  });

  it("never drops a check it does not know, and never shows its id", () => {
    const r = checkReport(details([{ id: "new_thing", status: "warn", value: null }], "check"), { deadTime: false, footprint: true, intensityTag: "" });
    expect(r?.headline).toBe("Check 1 thing");
    expect(JSON.stringify(r)).not.toContain("new_thing\",\"text");
    expect(r?.lines[0].text).toBe("Another check did not pass");
  });

  it("has nothing to say before the checks are in", () => {
    expect(checkReport({ ...details([], "ok"), checks: null }, { deadTime: false, footprint: true, intensityTag: "" })).toBeNull();
  });
});

describe("the drawn map", () => {
  const map: DataStruct = {
    time: [0, 1, 2, 3],
    labels: ["2Theta", "Omega", "Intensity"],
    units: ["deg", "deg", "cps"],
    values: [[1.01, 0.5, 100], [1.03, 0.5, 5], [2.01, 1, 0], [2.03, 1, 10]],
    metadata: { map_shape: [2, 2], mesh_kind: "snapshot" },
  };

  it("puts the specular beam at a fixed x", () => {
    const m = mapFrames(map);
    expect(m.frames.map((f) => f.omega)).toEqual([0.5, 1]);
    expect(Array.from(m.frames[1].x, (x) => x.toFixed(2))).toEqual(["0.01", "0.03"]);
    expect([m.min, m.max]).toEqual([5, 100]);
  });

  it("divides stored counts by the count time", () => {
    const m = mapFrames({ ...map, units: ["deg", "deg", "counts"], metadata: { ...map.metadata, counting_time: 2 } });
    expect(Array.from(m.frames[0].rate)).toEqual([50, 2.5]);
  });

  it("finds the nearest row and round ticks", () => {
    expect(nearest([0.1, 0.2, 0.3], 0.26)).toBe(2);
    expect(ticks(-0.2, 0.2, 4)).toEqual([-0.2, -0.1, 0, 0.1, 0.2]);
  });
});

describe("typed values that cannot be used", () => {
  it("names the box: the automatic value never stands in for a typed one", () => {
    expect(formProblem(DEFAULT_FORM)).toBeNull();
    for (const [key, text] of [["band", "-1"], ["band", "abc"], ["band", "0"], ["directBeam", "3,000,000"], ["window", "0"], ["gap", "-0.1"], ["ridgeOffset", "x"], ["wavelength", "1.54 A"]] as const) {
      expect(formProblem({ ...DEFAULT_FORM, [key]: text }), `${key} ${text}`).toContain(`"${text}"`);
    }
  });
  it("accepts what means something: 0 for a gap, a dead time or a smallest error, a negative beam position", () => {
    expect(formProblem({ ...DEFAULT_FORM, band: "0.1", gap: "0", deadTime: "0", minError: "0", ridgeOffset: "-0.02", directBeam: "3e6" })).toBeNull();
  });
  it("asks for the angle spread it was told to use, and only then", () => {
    expect(formProblem({ ...DEFAULT_FORM, resolution: "given" })).toMatch(/angle spread/);
    expect(formProblem({ ...DEFAULT_FORM, resolution: "given", divergence: "0.01" })).toBeNull();
    expect(formProblem({ ...DEFAULT_FORM, divergence: "abc", beamWidth: "abc" }), "not in use").toBeNull();
  });
});
