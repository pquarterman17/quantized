import { describe, expect, it } from "vitest";

import type { AxisFormat } from "./axisFormat";
import { figureDivides, originDividePatch, originPanelFmt, withY2PanelFmt } from "./originTickDivide";
import { figureTickMarks, originTicksFmt } from "./originTickMarks";
import type { OriginFigure } from "./types";

const AUTO: AxisFormat = { mode: "auto", digits: 2 };
const IN = { major: "in", minor: "in" } as const;
const NONE = { major: "none", minor: "none" } as const;
const fig = (extra: Record<string, unknown>): OriginFigure =>
  ({ name: "Graph1", x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 0, annotations: [], ...extra }) as OriginFigure;

describe("Origin tick marks (F-1067)", () => {
  it("gives an axis Origin's directions through the axis popup's own lines.major / lines.minor", () => {
    expect(originTicksFmt(AUTO, IN)).toEqual({ ...AUTO, lines: { major: { dir: "in" } } });
    expect(originTicksFmt(AUTO, { major: "in", minor: "none" }).lines).toEqual({ major: { dir: "in" }, minor: { dir: "none" } });
    expect(originTicksFmt(AUTO, NONE).lines).toEqual({ major: { dir: "none" } });
  });

  it("keeps the rest of the axis lines and an own length", () => {
    const own: AxisFormat = { ...AUTO, lines: { major: { length: 6 }, labels: { show: false } } };
    expect(originTicksFmt(own, IN).lines).toEqual({ major: { length: 6, dir: "in" }, labels: { show: false } });
  });

  it("drops an earlier page's directions on a page with the default ones, and only those", () => {
    const earlier = originTicksFmt({ ...AUTO, lines: { major: { length: 6 }, labels: { show: false } } }, { major: "in", minor: "none" });
    expect(originTicksFmt(earlier, undefined).lines).toEqual({ major: { length: 6 }, labels: { show: false } });
    expect(originTicksFmt(originTicksFmt(AUTO, IN), undefined)).toEqual(AUTO);
    expect(originTicksFmt(AUTO, undefined)).toBe(AUTO);
  });

  it("an in / out pair replaces a different earlier pair", () => {
    const first = originTicksFmt(AUTO, { major: "in", minor: "none" });
    expect(originTicksFmt(first, IN).lines).toEqual({ major: { dir: "in" } });
  });

  it("reads the marks of a layer; a double-Y pair's right axis is the upper layer's Y", () => {
    const main = fig({ tick_marks: { x: IN, y: NONE } });
    const upper = fig({ tick_marks: { y: IN } });
    expect(figureTickMarks(main)).toEqual({ x: IN, y: NONE });
    expect(figureTickMarks(main, upper)).toEqual({ x: IN, y: NONE, y2: IN });
    expect(figureTickMarks(fig({}))).toEqual({});
    expect(figureDivides(fig({})).ticks).toBeUndefined();
  });

  it("applies to the plot's axes, the right one only when it has marks of its own", () => {
    const d = figureDivides(fig({ tick_marks: { x: IN } }), fig({ tick_marks: { y: NONE } }));
    const patch = originDividePatch({ xFmt: AUTO, yFmt: AUTO, y2Fmt: null }, d);
    expect(patch.xFmt.lines?.major?.dir).toBe("in");
    expect(patch.yFmt.lines).toBeUndefined();
    expect(patch.y2Fmt?.lines?.major?.dir).toBe("none");
    // the next page has the default marks: nothing of this one stays
    const next = originDividePatch(patch, {});
    expect(next.xFmt.lines).toBeUndefined();
    expect(next.y2Fmt?.lines).toBeUndefined();
  });

  it("gives a spatial panel its marks and merges them with its hidden numbers", () => {
    const panel = originPanelFmt(fig({ tick_marks: { x: IN, y: NONE }, tick_labels_hidden: ["y"] }));
    expect(panel?.x).toEqual({ lines: { major: { dir: "in" } } });
    expect(panel?.y).toEqual({ lines: { labels: { show: false }, major: { dir: "none" } } });
    expect(panel?.y2).toEqual({});
  });

  it("carries the right axis of a merged panel pair: its hidden numbers and its marks (F-1066, F-1067)", () => {
    const left = originPanelFmt(fig({ tick_label_divide: { left: 10 } }));
    const right = withY2PanelFmt(left, fig({ tick_labels_hidden: ["y"], tick_marks: { y: IN } }));
    expect(right?.y2).toEqual({ lines: { labels: { show: false }, major: { dir: "in" } } });
    expect(right?.y).toEqual({ divide: 10, divideMark: false });
    expect(withY2PanelFmt(left, fig({ tick_labels_hidden: ["x"] }))).toBe(left);
  });
});

describe("Origin minor ticks and opposite side (F-1110, F-1111)", () => {
  it("reads a minor count and an opposite side with or without directions", () => {
    const main = fig({ tick_marks: { x: IN }, minor_ticks: { x: 3, y: 4 }, tick_sides: { y: { ticks: true } } });
    expect(figureTickMarks(main)).toEqual({ x: { ...IN, count: 3 }, y: { count: 4, opposite: { ticks: true } } });
  });

  it("draws the minor count through AxisFormat.minor and keeps the default directions untouched", () => {
    const got = originTicksFmt(AUTO, { count: 3 });
    expect(got).toEqual({ ...AUTO, minor: 3 });
    expect(got.lines).toBeUndefined();
    expect(originTicksFmt(got, { ...IN, count: 3 })).toEqual({ ...AUTO, minor: 3, lines: { major: { dir: "in" } } });
  });

  it("a page that draws no minors removes an earlier page's count", () => {
    expect(originTicksFmt({ ...AUTO, minor: 4 }, undefined)).toEqual(AUTO);
    expect(originTicksFmt({ ...AUTO, minor: 4 }, { count: 2 }).minor).toBe(2);
  });

  it("shows the opposite side's line and ticks, and takes only those back, keeping its labels", () => {
    const on = originTicksFmt({ ...AUTO, lines: { opposite: { labels: true } } }, { opposite: { ticks: true } });
    expect(on.lines?.opposite).toEqual({ labels: true, line: true, ticks: true });
    expect(originTicksFmt(on, undefined).lines).toEqual({ opposite: { labels: true } });
    expect(originTicksFmt(originTicksFmt(AUTO, { opposite: { ticks: true } }), undefined)).toEqual(AUTO);
    expect(originTicksFmt(AUTO, { opposite: { ticks: false } }).lines?.opposite).toEqual({ line: true, ticks: false });
  });

  it("applies through the plot's axes and a spatial panel", () => {
    const f = fig({ minor_ticks: { x: 1 }, tick_sides: { x: { ticks: true } } });
    const patch = originDividePatch({ xFmt: AUTO, yFmt: AUTO, y2Fmt: null }, figureDivides(f));
    expect(patch.xFmt.minor).toBe(1);
    expect(patch.xFmt.lines?.opposite).toEqual({ line: true, ticks: true });
    expect(originDividePatch(patch, {}).xFmt).toEqual(AUTO);
    expect(originPanelFmt(f)?.x).toEqual({ minor: 1, lines: { opposite: { line: true, ticks: true } } });
  });
});
