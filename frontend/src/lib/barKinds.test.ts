// The fill baseline, the 100 % stack and the side-by-side bars (wave 52). The shared contract with the export is
// `tests/fixtures/wire/bar_kinds.json` (Python half: `tests/test_calc_figure_bar_kinds.py`).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import { PERCENT_TITLE, cleanFillBase, fillBottom, percentAxes, percentShare, sideGeometry, sideGroup, sideMembers, stackedAll } from "./barKinds";
import { kindsWire } from "./barKindsWire";
import { loadMarks } from "./marksLoader";
import type { PlotPayload } from "./plotdata";
import { errorReach } from "./uplotErrorRange";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/bar_kinds.json"), "utf8")) as {
  title: string;
  share: { columns: Record<string, number[]>; expect: Record<string, ([number, number] | null)[]> };
  side: { count: number; gap: number; share: number; width: number; offsets: number[] }[];
  baseline: { base: "axis" | number; log: boolean; min: number; to: number; said: boolean }[];
  room: { xs: number[]; ends: [number, number] }[];
};

beforeAll(loadMarks);

describe("the shared numbers", () => {
  it("the share axis title is the export's", () => expect(PERCENT_TITLE).toBe(FIX.title));

  it("a row's share is the fixture's, and a row with no share draws nothing", () => {
    const names = Object.keys(FIX.share.columns);
    const data = [[0, 1, 2, 3], ...names.map((n) => FIX.share.columns[n])];
    const all = names.map((_, k) => k + 1);
    names.forEach((n, k) => {
      for (let r = 0; r < 4; r++) {
        const got = percentShare(data, all, all.slice(0, k), k + 1, r);
        const want = FIX.share.expect[n][r];
        if (want === null) expect(got).toBeNull();
        else expect(got).toEqual(want);
      }
    });
  });

  it("each side-by-side bar sits where the fixture puts it", () => {
    for (const c of FIX.side) {
      for (let k = 0; k < c.count; k++) {
        const g = sideGeometry(c.count, k, c.gap, c.share);
        expect(g.width).toBeCloseTo(c.width, 12);
        expect(g.offset).toBeCloseTo(c.offsets[k], 12);
      }
    }
  });

  it("a baseline ends where the fixture says; below zero on a log axis it runs to the axis and says so", () => {
    for (const c of FIX.baseline) {
      const got = fillBottom(c.base, c.log, c.min);
      expect(got.to).toBe(c.to);
      expect(!!got.why).toBe(c.said);
    }
  });

  it("the first and last bar get half a slot, on an automatic range, only where a bar is drawn", () => {
    for (const c of FIX.room) {
      const payload = { data: [c.xs, c.xs.map(() => 1)], series: [{ label: "Y", unit: "" }] } as unknown as PlotPayload;
      const reach = errorReach(payload, undefined, undefined, [{ bars: true }]);
      const ends = (reach ?? []).filter((e) => e.on === "x").flatMap((e) => e.rows.flat());
      expect([Math.min(...ends), Math.max(...ends)]).toEqual(c.ends);
      expect(errorReach(payload, undefined, undefined, [{}])).toBeNull(); // a plot without bars is untouched
      expect(errorReach(payload, undefined, undefined, [{ bars: true, hist: { begin: 0, end: 1, width: 1, closed: "left", lastBin: "full" } }])).toBeNull();
    }
  });
});

describe("what is read from a saved style", () => {
  it("a bad baseline is read as absent", () => {
    expect(cleanFillBase("axis")).toBe("axis");
    expect(cleanFillBase(2)).toBe(2);
    for (const bad of [undefined, "zero", Number.NaN, Infinity, [1], null, true]) expect(cleanFillBase(bad)).toBeUndefined();
  });

  it("a share axis is the axis of a flagged stacked series, Y and Y2 only", () => {
    const styles = [{ stack: true, stackPercent: true }, { stack: true }, { stack: true, stackPercent: true }, { stackPercent: true }];
    expect([...percentAxes(styles, [0, 0, 1, 0])].sort()).toEqual([0, 1]);
    expect([...percentAxes(styles, [0, 0, 2, 0])]).toEqual([0]); // a Y3 axis keeps its raw values
    expect(stackedAll(styles, [0, 0, 1, 0], 0)).toEqual([1, 2]);
  });

  it("the group is the bar curves flagged on one axis; a stacked, floating or lone bar is outside it", () => {
    const s = [{ bars: true, barSide: true, barWidth: 0.8, barGap: 0.25 }, { bars: true, barSide: true }, { bars: true, barSide: true, stack: true }];
    const all = sideMembers(s, [0, 0, 0], 1)!;
    expect(all).toEqual([0, 1]);
    expect(sideGroup(s, all, all, 1)).toEqual({ count: 2, index: 1, gap: 0.25, share: 0.8 });
    expect(sideMembers(s, [0, 1, 0], 0)).toBeNull(); // the other is on another axis
    expect(sideMembers(s, [0, 0, 0], 2)).toBeNull();
    expect(sideMembers([{ bars: true, barSide: true, barGap: 7 }], [0], 0)).toBeNull();
    expect(sideGroup(s, all, [1], 1)).toBeNull(); // the first curve is hidden: the other is alone, a plain bar
    expect(sideGroup(s, all, [0], 0)).toBeNull();
  });

  it("the wire carries only what the canvas would draw", () => {
    expect(kindsWire({ fill: "under", fillBase: "axis" })).toEqual({ fill_base: "axis" });
    expect(kindsWire({ fill: "under", fillBase: 3 })).toEqual({ fill_base: 3 });
    expect(kindsWire({ fill: "under", fillBase: 3, stack: true })).toEqual({}); // a stacked area has no baseline
    expect(kindsWire({ fillBase: 3 })).toEqual({}); // no fill under it
    expect(kindsWire({ fill: "under", fillBase: Number.NaN })).toEqual({});
    expect(kindsWire({ stack: true, stackPercent: true })).toEqual({ stack_percent: true });
    expect(kindsWire({ stackPercent: true })).toEqual({});
    expect(kindsWire({ bars: true, barSide: true, barGap: 0.2 })).toEqual({ bar_side: true, bar_gap: 0.2 });
    expect(kindsWire({ bars: true, barSide: true, barGap: 2 })).toEqual({ bar_side: true });
    expect(kindsWire({ bars: true, barSide: true, stack: true })).toEqual({});
    expect(kindsWire({ bars: true })).toEqual({});
  });
});
