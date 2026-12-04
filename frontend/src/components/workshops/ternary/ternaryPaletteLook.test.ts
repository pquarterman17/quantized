import { describe, expect, it } from "vitest";

import { DEFAULT_TERNARY_FIELD, sanitizeTernaryField, type TernaryField } from "../../../lib/ternaryProject";
import { ternaryChoice, ternaryMplCmap, ternaryPalette, withTernaryChoice, withTernaryReverse } from "./ternaryPaletteLook";

const field = (p: Partial<TernaryField> = {}): TernaryField => ({ ...DEFAULT_TERNARY_FIELD, kind: "contour", ...p });

describe("the ternary field's palette", () => {
  it("a field without a look has the colormap name it always had", () => {
    expect(ternaryMplCmap(field())).toBe("viridis");
    expect(ternaryMplCmap(field({ cmap: "rdbu" }))).toBe("RdBu_r");
    expect(ternaryChoice(field({ cmap: "gray" }))).toBe("gray");
  });
  it("another palette and reversal name matplotlib's colormap", () => {
    expect(ternaryMplCmap(field({ look: { palette: { name: "plasma" } } }))).toBe("plasma");
    expect(ternaryMplCmap(field({ look: { palette: { name: "pig", reverse: true } } }))).toBe("PiYG_r");
    expect(ternaryMplCmap(field({ cmap: "rdbu", look: { palette: { reverse: true } } }))).toBe("RdBu");
  });
  it("a hand-edited look is read safely", () => {
    expect(ternaryPalette(field({ look: { palette: { name: "nope", reverse: "yes" } } }))).toEqual({});
    expect(ternaryPalette(field({ look: { palette: [1] } }))).toEqual({});
    expect(ternaryMplCmap(field({ look: { palette: 7 } }))).toBe("viridis");
  });
  it("choosing keeps the reversal; a built-in colormap goes back to cmap", () => {
    const f = field({ look: { palette: { name: "plasma", reverse: true } } });
    expect(withTernaryChoice(f, "magma")).toEqual({ cmap: "magma", look: { palette: { reverse: true } } });
    expect(withTernaryChoice(field(), "jet")).toEqual({ look: { palette: { name: "jet" } } });
    expect(withTernaryReverse(field(), true)).toEqual({ look: { palette: { reverse: true } } });
    expect(withTernaryReverse(field(), false)).toEqual({ look: undefined });
  });
  it("the eager project loader keeps the look as stored and a field without one is unchanged", () => {
    expect(sanitizeTernaryField({ kind: "contour", look: { palette: { name: "plasma" } } }).look).toEqual({ palette: { name: "plasma" } });
    expect("look" in sanitizeTernaryField({ kind: "contour" })).toBe(false);
    expect("look" in sanitizeTernaryField({ look: 5 })).toBe(false);
  });
});
