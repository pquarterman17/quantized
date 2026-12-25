import { describe, expect, it } from "vitest";

import type { ForceResult } from "../../../lib/api/forceCurve";
import { guessForcePicks, knownUnit, DEFL_UNITS, Z_UNITS } from "./forceGuess";
import { DEFAULT_SETTINGS, forceBody } from "./forceRequest";
import { forceReport, forceRows, forceSummaryValues, forceTableCsv } from "./forceTable";
import { rawPlot, resultPlot } from "./forcePlot";

const col = (index: number, label: string) => ({ index, label });
const q = (value: number | null, error: number | null, unit: string, source = "", note = "") => ({ value, error, unit, source, note });

const RES: ForceResult = {
  unit: "nm", z_direction: "toward", noise: 0.1, noise_unit: "nN", events: 1, checks: {}, turn_row: 3, runs: [[0, 4], [3, 7]],
  notes: ["a note"], warnings: ["a warning, with comma"],
  quantities: {
    adhesion_force: q(10, 0.5, "nN", "deepest point"), adhesion_energy: q(null, null, "aJ", "", "no separation"),
    contact_point: q(120, 0.3, "nm", "crossing"), spring_constant: q(0.5, null, "N/m", "typed"),
  },
  branches: [
    { name: "approach", z: [1, 2], deflection: [0, 1], baseline: [0, 0], separation: [3, 2], force: [0, 1], baseline_z: [1, 2], n_dropped: 0 },
    { name: "retract", z: [2, 1], deflection: [1, 0], baseline: [0, 0], separation: [2, 3], force: [1, -1], baseline_z: null, n_dropped: 0 },
  ],
};

describe("force curve window helpers", () => {
  it("guesses columns of an Asylum trace, a Bruker trace and a WSxM column pair", () => {
    expect(guessForcePicks([col(-1, "x"), col(0, "Raw"), col(1, "Defl"), col(2, "ZSnsr")])).toMatchObject({ z: 2, defl: 1, layout: "trace" });
    expect(guessForcePicks([col(-1, "Point"), col(0, "Deflection Error"), col(1, "Z sensor")])).toMatchObject({ z: 1, defl: 0 });
    const ws = guessForcePicks([col(-1, "Z"), col(0, "Normal force 1 forward"), col(1, "Normal force 1 backward")]);
    expect(ws).toEqual({ z: -1, defl: 0, retract: 1, layout: "columns" });
  });

  it("reads units strictly", () => {
    expect(knownUnit("um", Z_UNITS)).toBe("\u00b5m");
    expect(knownUnit("A", Z_UNITS)).toBe("\u00c5");
    expect(knownUnit("mV", DEFL_UNITS)).toBe("mV");
    expect(knownUnit("counts", DEFL_UNITS)).toBe("");
    expect(knownUnit("Volts", DEFL_UNITS)).toBe("V");
    expect(knownUnit("nanometers", Z_UNITS)).toBe("nm");
  });

  it("refuses a field that is not a number and sends only what was given", () => {
    expect(forceBody({ ...DEFAULT_SETTINGS, spring: { text: "abc", source: "typed", from: "" } }, [1], [1], null)).toMatch(/not a number/);
    expect(forceBody({ ...DEFAULT_SETTINGS, baseline: "window" }, [1], [1], null)).toMatch(/both ends/);
    const b = forceBody({ ...DEFAULT_SETTINGS, spring: { text: "0.5", source: "file", from: "the header" } }, [1], [2], null);
    expect(b).toMatchObject({ spring_constant: 0.5, spring_source: "the header" });
    expect(b).not.toHaveProperty("sensitivity");
  });

  it("sends the baseline wave and the DMT model as chosen", () => {
    expect(forceBody(DEFAULT_SETTINGS, [1], [1], null)).toMatchObject({ baseline_wave: "auto" });
    const b = forceBody({ ...DEFAULT_SETTINGS, baselineWave: "off", model: "dmt", radius: "20", poisson: "0.3" }, [1], [1], null);
    expect(b).toMatchObject({ baseline_wave: "off", model: "dmt", tip_radius_nm: 20, poisson: 0.3 });
  });

  it("tabulates every quantity with its source or reason", () => {
    const rows = forceRows(RES);
    expect(rows.map((r) => r.key)).toEqual(["adhesion_force", "adhesion_energy", "contact_point", "spring_constant"]);
    expect(rows[1]).toMatchObject({ value: "\u2014", note: "no separation" });
    const csv = forceTableCsv("f.ibw", RES);
    expect(csv.split("\r\n")[1]).toContain("Adhesion force,10,0.5,nN");
    expect(csv).toContain('"a warning, with comma"');
    expect(forceReport("f.ibw", RES)).toContain("Adhesion energy: \u2014");
  });

  it("gives batch values with force columns empty unless the force is in nN", () => {
    expect(forceSummaryValues(RES).slice(0, 2)).toEqual([10, 0.5]);
    const volts = { ...RES, quantities: { ...RES.quantities, adhesion_force: q(1.7, 0.1, "V") } };
    expect(forceSummaryValues(volts).slice(0, 2)).toEqual([null, null]);
  });

  it("plots approach and retract on one X column with gaps between them", () => {
    const p = resultPlot(RES);
    expect(p.payload.data[0]).toEqual([3, 2, 2, 3]);
    expect(p.payload.data[1]).toEqual([0, 1, null, null]);
    expect(p.payload.data[2]).toEqual([null, null, 1, -1]);
    expect(p.refLines.map((l) => l.axis)).toEqual(["y", "x"]);
    expect(rawPlot(RES).payload.series).toHaveLength(4);
  });
});
