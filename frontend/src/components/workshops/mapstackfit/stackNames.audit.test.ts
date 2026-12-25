import { describe, expect, it } from "vitest";
import { pairErrorMaps } from "./stackErrorPairing";
import { guessLayerValues } from "./stackGuess";
import type { Dataset } from "../../../lib/types";

const layers = (...names: string[]) => names.map((name) => ({ id: name, name, data: { metadata: {} } }) as unknown as Dataset);

describe("file names in the map stack fit", () => {
  it.each(["V[-5]", "Vg@-5", "bias:-5", "T,-5"])("reads the minus sign in %s", (first) => {
    expect(guessLayerValues(layers(first, first.replace("-5", "-10"))).values).toEqual(["-5", "-10"]);
  });

  it.each([
    [["V-5", "V0", "V5"], ["-5", "0", "5"]],
    [["loop B-1.5T.dat", "loop B-0.5T.dat", "loop B0.5T.dat"], ["-1.5", "-0.5", "0.5"]],
    [["film-10K", "film-20K", "film-30K"], ["10", "20", "30"]], // every name has one: a hyphen
    [["film-10K", "bulk20K", "bulk30K"], ["10", "20", "30"]], // not the same text before the number
    [["T_1.5K", "T_2.5K", "T_3.5K"], ["1.5", "2.5", "3.5"]],
  ])("reads the numbers of %j", (names, want) => {
    expect(guessLayerValues(layers(...names)).values).toEqual(want);
  });

  it("pairs error maps of names that end in a decimal and its unit", () => {
    const out = pairErrorMaps([{ id: "a", name: "T_1.5K" }, { id: "b", name: "T_2.5K.dat" }], [{ id: "e", name: "T_1.5K_err" }, { id: "f", name: "T_2.5K_err.dat" }]);
    expect(out).toEqual({ a: "e", b: "f" });
  });

  it("pairs error maps whose extension is a run number", () => {
    const out = pairErrorMaps([{ id: "a", name: "scan.001" }], [{ id: "e", name: "scan_err.001" }]);
    expect(out).toEqual({ a: "e" });
  });
});
