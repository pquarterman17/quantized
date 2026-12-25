import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { DEFAULT_FORM, savedCurve } from "./reflMapModel";
import { freeCurveName } from "./reflMapName";

const curve = { time: [1], values: [[1]], labels: ["R"], units: [""], metadata: {} };

const saved = (source: string, form = DEFAULT_FORM, datasets: Dataset[] = []): Dataset => {
  const out = savedCurve(curve, source, form, null);
  const name = freeCurveName(out.name, source, form, out.data.metadata, datasets);
  return { id: name, name, data: out.data };
};

describe("two curves made from detector maps", () => {
  it("never share a name: what differs, else a number", () => {
    const lib = [saved("film.xrdml")];
    expect(lib[0].name).toBe("film reflectivity");
    lib.push(saved("film.xrdml", { ...DEFAULT_FORM, band: "0.05" }, lib));
    expect(lib[1].name).toBe("film reflectivity, band 0.05");
    lib.push(saved("film.ras", DEFAULT_FORM, lib));
    expect(lib[2].name).toBe("film reflectivity, film.ras");
    lib.push(saved("film.xrdml", DEFAULT_FORM, lib));
    expect(lib[3].name).toBe("film reflectivity (2)");
    expect(new Set(lib.map((d) => d.name)).size).toBe(4);
  });
});
