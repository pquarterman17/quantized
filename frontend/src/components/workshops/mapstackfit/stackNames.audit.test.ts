import { describe, expect, it } from "vitest";
import { pairErrorMaps } from "./stackErrorPairing";
import { guessLayerValues } from "./stackGuess";
import type { Dataset } from "../../../lib/types";

const layers = (...names: string[]) => names.map((name) => ({ id: name, name, data: { metadata: {} } }) as unknown as Dataset);

describe("file names in the map stack fit", () => {
  it.each(["V[-5]", "Vg@-5", "bias:-5", "T,-5"])("reads the minus sign in %s", (first) => {
    expect(guessLayerValues(layers(first, first.replace("-5", "-10"))).values).toEqual(["-5", "-10"]);
  });

  it("pairs error maps whose extension is a run number", () => {
    const out = pairErrorMaps([{ id: "a", name: "scan.001" }], [{ id: "e", name: "scan_err.001" }]);
    expect(out).toEqual({ a: "e" });
  });
});
