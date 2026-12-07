// The look of the significance marks: the saved record's validation and its wire object, pinned by `tests/fixtures/wire/sig_look.json`
// (the export's pytest loads the same file), and the resolved marks of each plot type.

import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/sig_look.json";
import { cleanSigLook, SIG_GAP_DEFAULT, SIG_TIP_DEFAULT, sigLookWire } from "./sigLook";
import { resolveStatMarks } from "./statMarks";

describe("the shared wire fixture", () => {
  it.each(fixture.cases)("$name", (c) => {
    const clean = cleanSigLook(c.saved);
    expect(clean ?? null).toEqual(c.clean);
    expect(sigLookWire(clean)).toEqual(c.wire);
  });
  it("the layout defaults are the fixture's, and the layout's own constants", () => {
    expect([SIG_GAP_DEFAULT, SIG_TIP_DEFAULT]).toEqual([fixture.defaults.gap_percent, fixture.defaults.tip_percent]);
  });
});

describe("the resolved marks", () => {
  it("carry the look for the four categorical plots, validated, and nothing for an untouched plot", () => {
    for (const mode of ["box", "violin", "strip", "bar"] as const) {
      expect(resolveStatMarks(mode, { sigLook: { size: 9, lineWidth: -1 } }).sigLook).toEqual({ size: 9 });
      expect(resolveStatMarks(mode, {}).sigLook).toBeUndefined();
      expect("sigLook" in resolveStatMarks(mode, null)).toBe(false);
    }
    expect(resolveStatMarks("paired", { sigLook: { size: 9 } }).sigLook).toBeUndefined();
  });
});
