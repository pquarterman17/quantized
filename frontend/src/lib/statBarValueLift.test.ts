import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/stat_bar_values.json";
import { placeLabels, turnsToFit, type LabelAsk, type LabelBar } from "./statBarValueLift";

type Case = { name: string; bars: { series: number; lo: number; hi: number; base_up: number; dir: 1 | -1; end: number; out: number; inner: number; edge: number; ask: { position: string; text_w: number; size: number; turn: boolean } | null }[]; expect: ({ at: number; side: number; turn: boolean; top: number } | null)[] };

const toBars = (c: Case): LabelBar[] =>
  c.bars.map((b) => ({
    series: b.series, lo: b.lo, hi: b.hi, baseUp: b.base_up, dir: b.dir, end: b.end, out: b.out, inner: b.inner, edge: b.edge,
    ask: b.ask && { position: b.ask.position as LabelAsk["position"], textW: b.ask.text_w, size: b.ask.size, turn: b.ask.turn },
  }));

describe("turn, place and lift of a statistics bar's value (shared fixture)", () => {
  for (const c of fixture.labels as Case[]) {
    it(c.name, () => {
      const got = placeLabels(toBars(c)).map((p) => (p ? { at: p.at, side: p.side, turn: p.turn, top: p.top } : null));
      expect(got).toEqual(c.expect);
    });
  }
  it("turns only a label wider than its bar, or one the user turned", () => {
    expect(turnsToFit(false, 30, 20)).toBe(true);
    expect(turnsToFit(false, 20, 20)).toBe(false);
    expect(turnsToFit(true, 5, 20)).toBe(true);
  });
});
