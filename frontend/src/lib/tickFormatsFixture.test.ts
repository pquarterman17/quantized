// One tick formatter per number look (thousands, percent, pattern), pinned by a wire fixture that the export's pytest
// (`tests/test_number_formats.py`, `calc/number_pattern.py`) loads too. The rules the cases pin: a label is made from its
// VALUE (and the tick spacing), never its position; percent of 0.5 is "50%" (value x 100); a value that rounds to zero
// has no minus; ties round away from zero; 1e21 and more read in exponent form; a decimal format floors its digits at
// what the spacing needs, a pattern does not.
//
// Regenerate only after a DELIBERATE rule change:
//   NUMBER_FORMATS_FIXTURE_WRITE=1 npx vitest run src/lib/tickFormatsFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { formatPattern, parseNumberPattern } from "./columnProps";
import { splitsIncrement } from "./autoTickValues";
import { numberLookValues, tickNumberText, type NumberLook } from "./tickFormats";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "number_formats.json");
const VALUES = [0, -0, 1, -1, 0.5, -0.5, 0.125, -0.125, 2.5, 1.005, 999.9995, 1234.5, -1234.5, 1234567.891, 1e-7, -1e-7, 0.00049, 1e15, 1e21, -1e21, 1e22, 123456789012345680000];
const PATTERNS = ["0", "0.00", "#,##0", "#,##0.00", "$#,##0.00", "0.0%", "0.00E+00", "000.0", "0.000 K", "0.0E+0%"];
// Tick lists: the digits floor comes from their spacing.
const TICKS: { name: string; look: NumberLook; ticks: number[] }[] = [
  { name: "thousands, zero and negatives", look: { digits: 0, thousands: true }, ticks: [-20000, -10000, 0, 10000, 20000] },
  { name: "thousands on a log axis' decades", look: { digits: 0, thousands: true }, ticks: [1, 10, 100, 1000, 10000, 1000000] },
  { name: "thousands, fine spacing floors the digits", look: { digits: 0, thousands: true }, ticks: [1000.25, 1000.5, 1000.75] },
  { name: "percent of a fraction axis", look: { digits: 0, percent: true }, ticks: [0, 0.25, 0.5, 0.75, 1] },
  { name: "percent, half is 50%", look: { digits: 0, percent: true }, ticks: [0.5] },
  { name: "percent, negative and tiny", look: { digits: 1, percent: true }, ticks: [-0.001, -0.0005, 0, 0.0005, 0.001] },
  { name: "percent, large", look: { digits: 0, percent: true, thousands: true }, ticks: [0, 100, 200, 300] },
  { name: "pattern with thousands and decimals", look: { digits: 2, pattern: "#,##0.00" }, ticks: [-1500, -0.001, 0, 1234.567, 1e21] },
  { name: "pattern scientific", look: { digits: 2, pattern: "0.00E+00" }, ticks: [-0.00012, 0, 5e-7, 123456, 1e22] },
  { name: "pattern is exact, no floor from the spacing", look: { digits: 2, pattern: "0.0" }, ticks: [0.01, 0.02, 0.03] },
];

const labels = (look: NumberLook, ticks: number[]): string[] => {
  const incr = splitsIncrement(ticks, 0);
  return ticks.map((v) => tickNumberText(look, v, incr));
};

describe("tick number formats wire fixture", () => {
  const computed = {
    pattern_cases: PATTERNS.map((pattern) => {
      const p = parseNumberPattern(pattern);
      if (typeof p === "string") throw new Error(p);
      return { pattern, values: VALUES, labels: VALUES.map((v) => formatPattern(v, p)) };
    }),
    tick_cases: TICKS.map((c) => ({ name: c.name, fmt: c.look, ticks: c.ticks, labels: labels(c.look, c.ticks) })),
  };

  it("matches the fixture the export loads", () => {
    if (process.env.NUMBER_FORMATS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(computed, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(computed)));
  });

  it("states the rules", () => {
    const by = (n: string) => computed.tick_cases.find((c) => c.name === n)!.labels;
    expect(by("percent, half is 50%")).toEqual(["50%"]);
    expect(by("percent of a fraction axis")).toEqual(["0%", "25%", "50%", "75%", "100%"]);
    expect(by("thousands, zero and negatives")).toEqual(["-20,000", "-10,000", "0", "10,000", "20,000"]);
    expect(by("thousands, fine spacing floors the digits")).toEqual(["1,000.25", "1,000.50", "1,000.75"]);
    expect(by("pattern is exact, no floor from the spacing")).toEqual(["0.0", "0.0", "0.0"]);
    expect(tickNumberText({ digits: 2, thousands: true }, -0.001, 0)).toBe("0.00"); // no minus on a zero
    expect(tickNumberText({ digits: 2, thousands: true }, 1e21, 0)).toBe("1.00e+21");
    expect(tickNumberText({ digits: 0, percent: true }, Number.NaN, 1)).toBe("");
  });

  it("labels by value: shuffled and thinned ticks give the same text per value", () => {
    const look: NumberLook = { digits: 0, thousands: true };
    const ticks = [0, 1000, 2000, 3000, 4000];
    const forward = new Map(ticks.map((v, i) => [v, labels(look, ticks)[i]]));
    const shuffled = [3000, 0, 4000, 2000, 1000];
    const text = numberLookValues({ mode: "fixed", ...look })(undefined as never, shuffled, 0, 0, 1000) as string[];
    shuffled.forEach((v, i) => expect(text[i]).toBe(forward.get(v)));
  });
});
