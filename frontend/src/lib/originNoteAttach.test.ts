// F-1215: tests/fixtures/wire/note_attach.json is read by calc/figure_note_attach.py's test too.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { attachEnd, scaledBox, type Box, type Pt } from "./originNoteAttach";

type Case = { name: string; end: Pt; other: Pt; old: Box; new: Box; tol: number; expect: Pt | null };
const FX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/note_attach.json"), "utf-8")) as { cases: Case[] };

describe("originNoteAttach", () => {
  it.each(FX.cases)("$name", (c) => {
    const got = attachEnd(c.end, c.other, c.old, c.new, c.tol);
    if (c.expect === null) expect(got).toBeNull();
    else {
      expect(got![0]).toBeCloseTo(c.expect[0], 5);
      expect(got![1]).toBeCloseTo(c.expect[1], 5);
    }
  });
  it("scales a box about its anchor", () => expect(scaledBox([0, 0, 100, 60], [0, 0], 0.5)).toEqual([0, 0, 50, 30]));
});
