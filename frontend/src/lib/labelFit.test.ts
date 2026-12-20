// The point-label fit rule, against the wire fixture it shares with calc/label_fit.py (S18 A-6).
import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/label_fit.json";
import { fitLabels, type FitItem, type FitStem } from "./labelFit";

describe("fitLabels", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const got = fitLabels(c.items as unknown as FitItem[], fixture.rect, fixture.opts, c.stems as unknown as FitStem[]);
      expect(got.map((g) => (g ? [g.left, g.top] : null))).toEqual(c.expect);
    });
  }
});
