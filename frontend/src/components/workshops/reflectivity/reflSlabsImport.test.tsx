// @vitest-environment node
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { parseSlabs } from "./reflSlabsImport";

const HEAD = "# thickness (A) interface (A) rho (1e-6/A^2) irho (1e-6/A^2) rhoM (1e-6/A^2) theta (degrees)";
const GOOD = [
  HEAD,
  "0 30 2.069 0 0 270",
  "60 3.4 3.49 0 0 270",
  "100 1.1 3.9 0.01 -0.5 270",
  "0 0 0 0 0 270",
].join("\n");

describe("parseSlabs (refl1d *-slabs.dat)", () => {
  it("lists layers from the ambient down, in app units, keeping each row's own roughness", () => {
    const res = parseSlabs(GOOD);
    if ("error" in res) throw new Error(res.error);
    expect(res.layers).toEqual([
      { preset: "", sld: 0, isld: 0, msld: 0, thickness: 0, roughness: 0 },
      { preset: "", sld: 3.9e-6, isld: 1e-8, msld: -0.5e-6, thickness: 100, roughness: 1.1 },
      { preset: "", sld: 3.49e-6, isld: 0, msld: 0, thickness: 60, roughness: 3.4 },
      { preset: "", sld: 2.069e-6, isld: 0, msld: 0, thickness: 0, roughness: 30 },
    ]);
    expect(res.note).toContain("Å⁻²");
  });

  it("accepts a table without magnetic columns", () => {
    const res = parseSlabs(["# thickness (A) interface (A) rho (1e-6/A^2) irho (1e-6/A^2)", "0 30 2.069 0", "0 0 0 0"].join("\n"));
    expect("layers" in res && res.layers.map((l) => l.msld)).toEqual([0, 0]);
  });

  it.each([
    ["an unknown column", GOOD.replace("theta (degrees)", "phase (rad)").replace(/ 270/g, " 1"), /"phase"/],
    ["an unknown unit", GOOD.replace("rho (1e-6/A^2)", "rho (1/nm^2)"), /1\/nm\^2/],
    ["a missing required column", GOOD.replace("interface (A) ", ""), /no interface/],
    ["a moment not along the field", GOOD.replace("100 1.1 3.9 0.01 -0.5 270", "100 1.1 3.9 0.01 -0.5 180"), /180 degrees/],
    ["a short row", GOOD.replace("60 3.4 3.49 0 0 270", "60 3.4 3.49"), /row 2/],
    ["a file that is not a slab table", "hello\n1 2 3", /not a refl1d slabs file/],
  ])("refuses %s and loads nothing", (_n, text, why) => {
    const res = parseSlabs(text);
    expect(res).toMatchObject({ error: expect.stringMatching(why) });
  });
});

// A COPY of the corpus file (never read in place, never added to the repo); skipped without the corpus.
const corpus = join(process.cwd(), "..", "..", "..", "..", "..", "test-data", "ncnr", "reflectometry", "PNR_SC_NSF");
describe.skipIf(!existsSync(join(corpus, "nbau_pnr-0-slabs.dat")))("realdata: nbau slabs", () => {
  const dir = mkdtempSync(join(tmpdir(), "qz-slabs-"));
  const copy = (n: string) => {
    copyFileSync(join(corpus, n), join(dir, n));
    return readFileSync(join(dir, n), "utf8");
  };
  it("reads the magnetic stack (91 rows, moment 270 degrees) and the bare-substrate stack (3 rows)", () => {
    const a = parseSlabs(copy("nbau_pnr-0-slabs.dat"));
    const b = parseSlabs(copy("nbau_pnr-1-slabs.dat"));
    if ("error" in a || "error" in b) throw new Error("nbau slabs refused");
    expect(a.layers).toHaveLength(91);
    expect(a.layers[0]).toMatchObject({ sld: 0, thickness: 0 });
    expect(a.layers.at(-1)).toMatchObject({ sld: 2.069e-6, roughness: 29.893422841699 });
    expect(a.layers.some((l) => (l.msld ?? 0) < 0)).toBe(true);
    expect(b.layers).toHaveLength(3);
    expect(b.layers[1]).toMatchObject({ sld: 3.49e-6, thickness: 59.9192271641378 });
  });
});
