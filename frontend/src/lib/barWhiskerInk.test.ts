// The part of an error whisker on a bar of the whisker's own colour is drawn in the bar's contrast ink; pinned by
// `tests/fixtures/wire/bar_whisker_ink.json`, which `tests/test_bar_whisker_ink.py` reads too.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { WHISKER_MIN_CONTRAST, whiskerInsideInk } from "./barWhiskerInk";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/bar_whisker_ink.json"), "utf-8")) as {
  min_contrast: number;
  cases: { name: string; ink: string; face: string; alpha: number; paper: string; expect: string | null }[];
};

describe("whisker ink on a bar", () => {
  it("has the export's threshold", () => expect(WHISKER_MIN_CONTRAST).toBe(FIX.min_contrast));
  it.each(FIX.cases)("$name", (c) => expect(whiskerInsideInk(c.ink, c.face, c.alpha, c.paper)).toBe(c.expect));
  it("reads nothing it cannot parse as no change", () => expect(whiskerInsideInk("not-a-colour", "#fff", 1, "#000")).toBeNull());
});
