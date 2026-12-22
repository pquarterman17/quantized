import { describe, expect, it } from "vitest";

import { perAngstromSq } from "../../../lib/reflMagUnit";
import { errorText, fitCells, freshFit, setInfos, shownValue, storedValue } from "./reflWsCells";
import type { WsParamResult } from "./reflWsResults";
import { makeModel, polarizedData } from "./modelPane.testkit";

const P = (over: Partial<WsParamResult>): WsParamResult => ({ name: "L1.msld", value: 1e-6, stderr: 1e-7, vary: true, at_bound: false, tie: null, ...over }) as WsParamResult;

describe("a magnetic SLD typed in a unit is read back as typed", () => {
  it("800 in kA/m, stored in Å⁻², shows 800 again", () => {
    const stored = storedValue("msld", 800, "kam");
    expect(stored).toBeCloseTo(800 / perAngstromSq("kam"), 14);
    expect(shownValue("msld", stored, "kam")).toBe(800);
  });
  it("emu/cm³ and kA/m are the same number; the SLD unit is the 10⁻⁶ scale", () => {
    expect(shownValue("msld", 1e-6, "emu")).toBe(shownValue("msld", 1e-6, "kam"));
    expect(shownValue("msld", 1.5e-6, "sld")).toBe(1.5);
    expect(storedValue("msld", 1.5, "sld")).toBe(1.5e-6);
  });
  it("only the magnetic SLD follows the unit", () => {
    expect(shownValue("sld", 4e-6, "kam")).toBe(4);
    expect(storedValue("thickness", 120, "kam")).toBe(120);
  });
});

describe("the fit's word about a cell", () => {
  it("takes the fitted, free, untied parameters", () => {
    const cells = fitCells([P({}), P({ name: "L1.sld", vary: false }), P({ name: "S2.L1.msld", tie: "L1.msld" }), P({ name: "L1.thickness", derived: true })]);
    expect([...cells.keys()]).toEqual(["L1.msld"]);
  });
  it("marks a limit and a parameter the data do not determine", () => {
    const cells = fitCells([P({ at_bound: true }), P({ name: "L2.msld", not_determined: true, stderr: null })]);
    expect(cells.get("L1.msld")?.atLimit).toBe(true);
    expect(cells.get("L2.msld")?.notDetermined).toBe(true);
  });
  it("is dropped once the cell holds another number", () => {
    const cell = fitCells([P({})]).get("L1.msld");
    expect(freshFit(cell, 1e-6)).toBeDefined();
    expect(freshFit(cell, 2e-6)).toBeUndefined();
  });
  it("writes an error in the cell's unit, to two figures", () => {
    expect(errorText("msld", 1.234e-7, "sld")).toBe("± 0.12");
    expect(errorText("thickness", 0.84, "sld")).toBe("± 0.84");
    expect(errorText("thickness", 312, "sld")).toBe("± 312");
  });
});

describe("the data sets as the table names them", () => {
  const model = () => ({ ...makeModel({ data: ["S1", "S2", "S3"].map((s) => ({ ...polarizedData[0], sample: s as "S1" })) }), samples: [{ id: "S1" as const, label: "Sample 1" }, { id: "S2" as const, label: "Sample 2" }, { id: "S3" as const, label: "40 mT" }] });
  it("a default label gives way to the file's name, and the user's own stays", () => {
    const sets = setInfos(model(), new Map([["d1", "film.refl"]]));
    expect(sets.map((s) => s.name)).toEqual(["Data set 1", "Data set 2", "40 mT"]);
  });
  it("one file, one name", () => {
    const m = makeModel({ data: ["S1", "S2"].map((s) => ({ ...polarizedData[0], sample: s as "S1" })) });
    expect(setInfos(m, new Map([["d1", "film.refl"]])).map((s) => s.name)).toEqual(["Data set 1", "Data set 2"]);
  });
  it("the colours are the plots' colours, in order", () => {
    expect(setInfos(model(), new Map()).map((s) => s.colour)).toEqual(["var(--series-1)", "var(--series-2)", "var(--series-3)"]);
  });
});
