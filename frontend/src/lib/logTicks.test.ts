import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { logDecadeLabels, logGridSplits, logMajorTickFilter, MIN_MINOR_GAP_PX, scaleFilter } from "./logTicks";
import { fixedLogAxisSplits } from "./uplotOpts";

/** A uPlot stand-in whose y axis (index 1, 30 px label spacing) spends
 *  `pxPerDecade` pixels per decade. */
const plotWith = (pxPerDecade: number) =>
  ({ axes: [{ scale: "x" }, { scale: "y" }], valToPos: (v: number) => -Math.log10(v) * pxPerDecade }) as unknown as uPlot;

const labelled = (out: (number | null)[]) => out.filter((v): v is number => v != null);

describe("logMajorTickFilter keeps decade labels apart", () => {
  // A SIMS depth profile spans ~25 decades; in a short window each decade gets
  // a few pixels, and labelling every one stacked the labels on each other.
  const splits = fixedLogAxisSplits(1e-2, 1e23);

  it("labels every decade when each one has room", () => {
    expect(labelled(logMajorTickFilter(plotWith(40), splits, 1))).toHaveLength(26);
  });

  it("thins to every n-th decade, anchored on 10^0, when they would crowd", () => {
    const kept = labelled(logMajorTickFilter(plotWith(10), splits, 1));
    expect(kept.map((v) => Math.round(Math.log10(v)))).toEqual([0, 3, 6, 9, 12, 15, 18, 21]);
  });

  it("gives the x axis uPlot's wider 50 px label spacing", () => {
    const kept = labelled(logMajorTickFilter(plotWith(40), splits, 0));
    expect(kept.map((v) => Math.round(Math.log10(v)))).toEqual([-2, 0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22]);
  });

  it("keeps the split array aligned for grid and tick marks", () => {
    expect(logMajorTickFilter(plotWith(10), splits, 1)).toHaveLength(splits.length);
  });
});

describe("logDecadeLabels on a sub-decade view", () => {
  // A stacked SIMS panel ranged 1e22..3e22 printed "10,000,000,000,000,000,000,000",
  // widening that panel's y gutter so the stacked plot areas no longer lined up.
  it("writes huge magnitudes as mantissa x 10^k", () => {
    expect(logDecadeLabels([1e22, 1.5e22, 2e22, 2.5e22, 3e22])).toEqual([
      "10²²",
      "1.5×10²²",
      "2×10²²",
      "2.5×10²²",
      "3×10²²",
    ]);
  });

  it("writes tiny magnitudes the same way, per value's own decade", () => {
    expect(logDecadeLabels([6e-6, 8e-6, 1e-5, 1.2e-5])).toEqual(["6×10⁻⁶", "8×10⁻⁶", "10⁻⁵", "1.2×10⁻⁵"]);
  });

  it("leaves ordinary magnitudes to the plain numeric labels", () => {
    expect(logDecadeLabels([0.8, 0.9, 1, 1.1])).toBeNull();
    expect(logDecadeLabels([2000, 4000, 6000, 8000])).toBeNull();
  });
});

describe("logGridSplits drops the 2-9 minors on a crowded decade axis", () => {
  const isDecade = (v: number) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9;
  const decades = (splits: number[]) => splits.filter(isDecade);

  it("keeps every minor on a roomy span of up to six decades", () => {
    const splits = fixedLogAxisSplits(2e-7, 0.1); // a PNR reflectivity curve
    expect(logGridSplits(plotWith(80), 1, splits)).toEqual(splits);
  });

  it("drops them past six decades even when every label fits", () => {
    const splits = fixedLogAxisSplits(1e15, 1e23); // a SIMS depth profile
    expect(logGridSplits(plotWith(40), 1, splits)).toEqual(decades(splits));
  });

  it("drops them whenever the decade labels are thinned", () => {
    const splits = fixedLogAxisSplits(1e-3, 1e2);
    expect(logGridSplits(plotWith(80), 1, splits)).toEqual(splits);
    expect(logGridSplits(plotWith(20), 1, splits)).toEqual(decades(splits));
  });

  it("leaves a sub-decade axis' arithmetic ticks alone", () => {
    const splits = fixedLogAxisSplits(0.7, 1.3, 0.1);
    expect(logGridSplits(plotWith(5), 1, splits)).toEqual(splits);
  });
});

describe("logGridSplits drops minors that would fuse (u7), as the export does", () => {
  const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/log_minor_grid.json");
  const fx = JSON.parse(readFileSync(FIXTURE, "utf8")) as {
    min_minor_gap_px: number;
    cases: { name: string; lo: number; hi: number; px_per_decade: number; kept: boolean }[];
  };
  it("uses the fixture's spacing", () => expect(MIN_MINOR_GAP_PX).toBe(fx.min_minor_gap_px));
  for (const c of fx.cases) {
    it(c.name, () => {
      const splits = fixedLogAxisSplits(c.lo, c.hi);
      const out = logGridSplits(plotWith(c.px_per_decade), 1, splits);
      expect(out.length > splits.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9).length).toBe(c.kept);
    });
  }
});

describe("logMajorTickFilter on a sub-decade view keeps labels apart", () => {
  // 2e-7..1.5e-6 by 1e-7: on a log axis the top ticks bunch together.
  const splits = fixedLogAxisSplits(2e-7, 1.5e-6, 1e-7);

  it("labels every arithmetic tick when they have room", () => {
    expect(logMajorTickFilter(plotWith(4000), splits, 1)).toEqual(splits);
  });

  it("drops a label closer than the minimum spacing to the last one kept", () => {
    const u = plotWith(200);
    const out = logMajorTickFilter(u, splits, 1);
    expect(out).toHaveLength(splits.length);
    const kept = labelled(out);
    expect(kept.length).toBeLessThan(splits.length);
    expect(kept[0]).toBe(splits[0]);
    const pos = kept.map((v) => u.valToPos(v, "y"));
    for (let i = 1; i < pos.length; i++) expect(Math.abs(pos[i] - pos[i - 1])).toBeGreaterThanOrEqual(30);
  });
});

describe("UX9-I: a few-decade view also labels 2 and 5", () => {
  // 0.3..10 read only "1, 10": two labels on a whole axis.
  const texts = (u: uPlot, splits: number[]) => {
    const kept = logMajorTickFilter(u, splits, 1);
    const text = logDecadeLabels(kept)!;
    return kept.flatMap((v, i) => (v == null || !text[i] ? [] : [text[i]]));
  };

  it("labels 5×10⁻¹, 1, 2, 5, 10 over 0.3..10 when the decade has room", () => {
    expect(texts(plotWith(200), fixedLogAxisSplits(0.3, 10))).toEqual(["5×10⁻¹", "1", "2", "5", "10"]); // 10⁻¹ notation, as its anchor
  });

  it("writes them in each decade's own notation beside 10^k anchors", () => {
    expect(texts(plotWith(200), fixedLogAxisSplits(3, 200))).toEqual(["5", "10", "20", "50", "10²", "2×10²"]);
  });

  it("keeps decades only when 1..2 is narrower than the label spacing", () => {
    expect(texts(plotWith(80), fixedLogAxisSplits(0.3, 10))).toEqual(["1", "10"]); // 1..2 is 24 px < 30 px
  });

  it("leaves a view of three or more decades on its decade anchors", () => {
    expect(labelled(logMajorTickFilter(plotWith(200), fixedLogAxisSplits(1e-3, 0.1), 1))).toEqual([1e-3, 1e-2, 0.1]);
  });
});

describe("a log axis over hundreds of decades still draws ticks", () => {
  // uPlot skips an axis whose increment search finds nothing; its built-in list
  // stops at 5e32, so a CSV of 1e-300 and 1e300 drew no Y ticks at all.
  const [lo, hi] = [1e-300, 1e300];

  it("hands uPlot one increment that spans the view, so the axis is never skipped", () => {
    const incrs = scaleFilter("log").incrs as unknown as (...a: unknown[]) => number[];
    const found = incrs(undefined, 1, lo, hi, 400, 30);
    expect(found).toHaveLength(1);
    expect((400 * found[0]) / (hi - lo)).toBeGreaterThanOrEqual(30); // uPlot's findIncr acceptance
  });

  it("labels a thinned handful of decades, every n-th, anchored on 10^0", () => {
    const splits = logGridSplits(plotWith(0.6), 1, fixedLogAxisSplits(lo, hi));
    const kept = labelled(logMajorTickFilter(plotWith(0.6), splits, 1));
    expect(kept.length).toBeGreaterThanOrEqual(5);
    expect(kept.length).toBeLessThanOrEqual(30);
    expect(kept.map((v) => Math.round(Math.log10(v))).every((k) => k % 50 === 0)).toBe(true);
    expect(logDecadeLabels(logMajorTickFilter(plotWith(0.6), splits, 1))!.filter(Boolean).length).toBe(kept.length);
  });

  it("leaves other scales' increments to uPlot", () => {
    expect(scaleFilter("linear").incrs).toBeUndefined();
  });
});
