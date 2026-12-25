import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { evenlySpaced, spacingErrorWithCause } from "./signalSpacingHint";

const ds = (time: number[], excludedRows?: number[]): Dataset =>
  ({ id: "d", name: "d", excludedRows, data: { time, values: time.map(() => [0]), labels: ["y"], units: [""], metadata: {} } }) as Dataset;
const even = Array.from({ length: 10 }, (_v, i) => i * 0.5);
const MSG = "X spacing is not uniform (maximum relative deviation 1); enable resampling explicitly";

describe("spacingErrorWithCause", () => {
  it("names the excluded row as the cause when the sheet itself is even, with both ways out", () => {
    const out = spacingErrorWithCause(MSG, ds(even, [4]), false)!;
    expect(out).toContain("1 excluded or filtered-out row is left out of this run");
    expect(out).toContain("worksheet itself is evenly spaced");
    expect(out).toContain('"Resample an irregular monotonic X grid"');
    expect(out).toContain('"Use excluded/filtered rows"');
    expect(spacingErrorWithCause(MSG, ds(even, [4, 5]), false)).toContain("2 excluded or filtered-out rows are left out");
  });
  it("a tool without 'Use excluded/filtered rows' is not told to tick it", () => {
    const out = spacingErrorWithCause(MSG, ds(even, [4]), false, { resampleLabel: "Resample onto an even grid", offersAllRows: false })!;
    expect(out).toContain('Tick "Resample onto an even grid"');
    expect(out).not.toContain("Use excluded/filtered rows");
  });
  it("leaves the message alone when the rows are not the cause", () => {
    expect(spacingErrorWithCause(MSG, ds([0, 1, 5, 6, 20, 21, 22], [2]), false)).toBe(MSG); // irregular on its own
    expect(spacingErrorWithCause(MSG, ds(even), false)).toBe(MSG); // nothing left out
    expect(spacingErrorWithCause(MSG, ds(even, [4]), true)).toBe(MSG); // every row already read
    expect(spacingErrorWithCause("some other error", ds(even, [4]), false)).toBe("some other error");
    expect(spacingErrorWithCause(null, ds(even, [4]), false)).toBeNull();
  });
  it("evenlySpaced follows the backend's rule: 1e-3 per step, or every row within a fifth of a step of an even grid", () => {
    expect(evenlySpaced(even)).toBe(true);
    expect(evenlySpaced([0, 1, 2.0005, 3])).toBe(true);
    expect(evenlySpaced([0, 1, 2.1, 3])).toBe(true);
    expect(evenlySpaced([3, 2.1, 1, 0])).toBe(true);
    expect(evenlySpaced([0, 1, 2.3, 3])).toBe(false);
    expect(evenlySpaced([0, 1, 3, 4])).toBe(false);
  });
});
