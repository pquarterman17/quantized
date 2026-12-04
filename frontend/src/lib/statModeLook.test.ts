import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/stat_mode_look.json";
import rule from "../../../tests/fixtures/wire/stat_marker_rule.json";
import inner from "../../../tests/fixtures/wire/violin_inner.json";
import { normalizeBoxLooks } from "./boxLook";
import { markScale, MARK_PT, QQ_LINE_DASH, REFERENCE_AXES_PT, SCALE_MAX, SCALE_MIN, stripDotDiameter, STRIP_DOT, innerLines, widthAt } from "./statMarkRule";
import { resolveStatMarks } from "./statMarks";
import { bandwidthFactor, cleanModeKeys } from "./statModeLook";
import { pairedLookWire, stripLooksWire, violinLooksWire } from "./statModeLookWire";

describe("the saved keys are validated where they are read", () => {
  it("keeps the good keys and drops a wrong type, an out-of-range number and an unknown name", () => {
    expect(cleanModeKeys({ bandwidth: "0.3", inner: "both", innerColor: "#ABCDEF", innerWidth: 2, lines: false, lineWidth: 3, increase: "#111111", same: "#222222" })).toEqual({
      bandwidth: "0.3", inner: "both", innerColor: "#abcdef", innerWidth: 2, lines: false, lineWidth: 3, increase: "#111111", same: "#222222",
    });
    expect(cleanModeKeys({ bandwidth: "0", inner: "stripes", innerColor: "red", innerWidth: -1, lines: "no", lineWidth: 99, increase: 5 })).toEqual({});
    expect(cleanModeKeys({ bandwidth: "silverman" })).toEqual({ bandwidth: "silverman" });
    expect(bandwidthFactor("scott")).toBeNull();
    expect(bandwidthFactor("0.25")).toBe(0.25);
  });
  it("rides the box's record and the per-mode marks", () => {
    const looks = normalizeBoxLooks({ "*": { bandwidth: "silverman", inner: "none" }, B: { inner: "bogus" } });
    expect(looks).toEqual({ "*": { bandwidth: "silverman", inner: "none" } });
    expect(resolveStatMarks("violin", { seriesLooks: looks }).modeLooks).toEqual(looks);
    expect(resolveStatMarks("paired", { seriesLooks: looks }).modeLooks).toEqual(looks);
    expect(resolveStatMarks("box", { seriesLooks: looks }).modeLooks).toBeUndefined(); // the box never reads another mode's looks
    expect(resolveStatMarks("violin", null).modeLooks).toBeUndefined();
  });
});

describe("the wire fixture the export loads too", () => {
  it("resolves the violin looks", () => {
    const looks = normalizeBoxLooks(fixture.violin.looks);
    expect(violinLooksWire(looks, fixture.violin.labels, fixture.violin.bases)).toEqual(fixture.violin.wire);
  });
  it("resolves the strip points look, null where a group has none", () => {
    const looks = normalizeBoxLooks(fixture.strip.looks);
    expect(stripLooksWire(looks, fixture.strip.labels, fixture.strip.bases, fixture.strip.jitter)).toEqual(fixture.strip.wire);
  });
  it("resolves the paired look", () => {
    expect(pairedLookWire(normalizeBoxLooks(fixture.paired.looks))).toEqual(fixture.paired.wire);
  });
  it("a look that only sets the kernel restyles no violin, and an untouched plot has no wire", () => {
    expect(violinLooksWire(normalizeBoxLooks({ "*": { bandwidth: "0.3" } }), ["A"], ["#000000"])).toBeUndefined();
    expect(violinLooksWire(undefined, ["A"], ["#000000"])).toBeUndefined();
    expect(pairedLookWire(undefined)).toBeNull();
  });
});

describe("one rule for the screen and the export marks", () => {
  it("holds the export's own numbers", () => {
    expect(REFERENCE_AXES_PT).toBe(rule.reference_axes_pt);
    expect([SCALE_MIN, SCALE_MAX]).toEqual([rule.scale_min, rule.scale_max]);
    expect(MARK_PT.qqPoint ** 2).toBeCloseTo(rule.qq_point_area, 9);
    expect(MARK_PT.pairedPoint ** 2).toBeCloseTo(rule.paired_point_area, 9);
    expect([MARK_PT.violinBar, MARK_PT.violinDot, MARK_PT.violinDotEdge]).toEqual([rule.violin_bar_pt, rule.violin_dot_pt, rule.violin_dot_edge_pt]);
    expect(QQ_LINE_DASH).toEqual([]);
    expect(rule.qq_line).toBe("solid");
    expect(STRIP_DOT).toEqual({ referencePlotPx: rule.strip_dot.reference_plot_px, diameterPx: rule.strip_dot.diameter_px, min: rule.strip_dot.min, max: rule.strip_dot.max });
  });
  it.each(rule.scale_cases)("scales a $plot_px px plot by $scale", (c) => expect(markScale(c.plot_px)).toBeCloseTo(c.scale, 9));
  it.each(rule.strip_cases)("draws the strip's dot $diameter px across on a $plot_px px plot", (c) => expect(stripDotDiameter(c.plot_px)).toBeCloseTo(c.diameter, 6));
});

describe("the lines inside a violin", () => {
  const profile = inner.profile.map(([value, halfWidth]) => ({ value, halfWidth }));
  it.each(inner.cases)("is $half wide at $value", (c) => expect(widthAt(profile, c.value)).toBeCloseTo(c.half, 9));
  it.each(inner.inner)("draws $kind", (c) => {
    const lines = innerLines(c.kind as "median" | "quartiles" | "both", c.q as [number, number, number], profile);
    expect(lines).toHaveLength(c.lines.length);
    lines.forEach((l, i) => {
      expect(l.value).toBe(c.lines[i].value);
      expect(l.half).toBeCloseTo(c.lines[i].half, 9);
      expect(l.dashed).toBe(c.lines[i].dashed);
    });
  });
});
