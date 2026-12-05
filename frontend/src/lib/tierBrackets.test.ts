import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { bracketNameLines, tierBracketSpans } from "./tierBrackets";

const FIX = JSON.parse(readFileSync(join(__dirname, "../../../tests/fixtures/wire/tier_brackets.json"), "utf-8")) as {
  cases: { centers: number[]; runs: [number, number][]; pitch: number; spans: [number, number][] }[];
  names: { text: string; width: number; lines: string[] }[];
};
const cut = (t: string, w: number) => (t.length <= w ? t : `${t.slice(0, Math.max(1, Math.floor(w) - 1))}…`);

describe("tier brackets (wire fixture tier_brackets.json)", () => {
  it.each(FIX.cases)("spans for $centers.length slots", (c) => {
    const got = tierBracketSpans(c.centers, c.runs.map(([first, last]) => ({ first, last })), c.pitch);
    got.forEach(([lo, hi], i) => {
      expect(lo).toBeCloseTo(c.spans[i][0], 9);
      expect(hi).toBeCloseTo(c.spans[i][1], 9);
    });
  });
  it.each(FIX.names)("name $text at $width", (n) => {
    expect(bracketNameLines(n.text, n.width, (t) => t.length, cut)).toEqual(n.lines);
  });
});
