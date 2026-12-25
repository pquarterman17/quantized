import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { domainNote } from "./reflWsDomainNotes";
import { friendlyParam, parseResultName, resultGroups, type WsParamResult } from "./reflWsResults";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../../../tests/fixtures/refl_domain_ties.json");

describe("what the server says about two domains, in one short sentence each", () => {
  const warnings = (JSON.parse(readFileSync(FIXTURE, "utf-8")) as { warnings: string[] }).warnings;

  it("every sentence the server writes (the fixture lists them) has a short form of one sentence", () => {
    for (const w of warnings) {
      const short = domainNote(w);
      expect(short, w).not.toBeNull();
      expect(short!.match(/[.:]/g)!.length, short!).toBeLessThanOrEqual(2);
      expect(short!.length, short!).toBeLessThan(100);
    }
  });

  it("the new sentences say what is not determined", () => {
    const by = (start: string): string => domainNote(warnings.find((w) => w.startsWith(start))!)!;
    expect(by("the second domain has no moment")).toMatch(/angle has no effect/);
    expect(by("the two domains have the same moment")).toMatch(/not determined/);
    expect(by("the data cannot tell the sign of the moment")).toMatch(/90 degrees/);
    expect(by("the angles of the two domains (L1.mangle, mix")).toMatch(/factor differ from 1/);
    // one data set's own second domain is named in the server's sentence
    expect(domainNote("the data cannot tell the sign of the moment of the second domain of data set S2 at 90 degrees: a moment ...")).toMatch(/90 degrees/);
  });

  it("another orientation that fits as well is said in one sentence", () => {
    expect(domainNote("the orientation is not determined: L1.mangle = 150 (degrees) predicts the same data as the best draw, and ...")).toMatch(/another set of angles fits as well/);
  });

  it("an unrelated warning is left alone", () => {
    expect(domainNote("parameters ended on a bound")).toBeNull();
  });
});

describe("the second domain's results are named plainly", () => {
  const res = (name: string, value: number, stderr: number | null = 0.02): WsParamResult => ({ name, value, stderr, vary: true, tie: null, at_bound: false, not_determined: false, derived: false, expr: null }) as WsParamResult;

  it("Second domain moment and Second domain angle", () => {
    expect(friendlyParam("mix.moment_scale", {}).label).toBe("Second domain moment");
    expect(friendlyParam("mix.moment_angle", {}).label).toBe("Second domain angle");
    expect(friendlyParam("mix.moment_angle", {}).prefix).toBe("");
    expect(parseResultName("mix.moment_scale")).toMatchObject({ group: "B", layer: null });
  });

  it("they are listed in the second stack's group, the angle in degrees", () => {
    const groups = resultGroups([res("mix.fraction", 0.3), res("mix.moment_scale", -0.62), res("mix.moment_angle", 41.5, 1.2)], { layerIds: [] });
    const rows = groups.find((g) => g.id === "B")!.rows;
    expect(rows.map((r) => r.label)).toEqual(["share", "Second domain moment", "Second domain angle"]);
    expect(rows[2].unit).toBe("°");
    expect(rows[1].valueText).toBe("-0.620");
  });
});
