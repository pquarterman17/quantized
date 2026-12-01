// Wave 34 stat-look34 (U1, C4): the marginal's "below the bin start" sentence and the strip's domain,
// pinned to `tests/fixtures/wire/stat_marginal_below.json` (its Python half: tests/test_marginal_below_note.py).
// The export footnote is the sentence the status line shows; the strip's axis reaches the last bin edge.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { marginalGeometry, type MarginalWire } from "./statMarginal";
import { belowStartText, marginalBelowNote } from "./statMarginalBelow";

const here = dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/stat_marginal_below.json"), "utf-8")) as {
  response: MarginalWire;
  note: string;
};

describe("the marginal below-start note", () => {
  it("is the sentence the export footnote carries", () => {
    expect(marginalBelowNote(fx.response)).toBe(fx.note);
  });
  it("says one point in the singular", () => {
    expect(belowStartText("x", 1)).toBe("1 point below the x bin start is not shown");
  });
  it("draws each strip's last bin whole: the geometry's domain reaches the last edge", () => {
    const geo = marginalGeometry(fx.response);
    for (const ax of ["x", "y"] as const) {
      const last = fx.response.marginals[ax].edges!.at(-1)!;
      expect(geo.domain[ax][1]).toBeGreaterThanOrEqual(last);
      const bars = geo.strips![ax];
      expect(bars.kind).toBe("histogram");
      if (bars.kind === "histogram") expect(bars.bars.at(-1)![1]).toBeLessThanOrEqual(geo.domain[ax][1]);
    }
  });
});
