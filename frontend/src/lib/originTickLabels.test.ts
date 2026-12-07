import { describe, expect, it } from "vitest";

import type { AxisFormat } from "./axisFormat";
import { figureDivides, originDividePatch } from "./originTickDivide";
import { figureHiddenLabels, originLabelsFmt } from "./originTickLabels";
import type { OriginFigure } from "./types";

const AUTO: AxisFormat = { mode: "auto", digits: 2 };
const fig = (hidden?: string[]): OriginFigure =>
  ({ name: "Graph1", x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 0, annotations: [], tick_labels_hidden: hidden }) as OriginFigure;
const fmts = { xFmt: AUTO, yFmt: AUTO, y2Fmt: null as AxisFormat | null };

describe("Origin hidden tick numbers", () => {
  it("reads the hidden axes of a layer and of a double-Y pair", () => {
    expect(figureHiddenLabels(fig(["x", "y"]))).toEqual({ x: true, y: true });
    expect(figureHiddenLabels(fig())).toEqual({});
    // the right axis is the upper layer's own Y
    expect(figureHiddenLabels(fig(), fig(["y"]))).toEqual({ y2: true });
    expect(figureHiddenLabels(fig(["y"]), fig())).toEqual({ y: true });
  });

  it("hides the numbers through lines.labels.show and leaves the rest of the format alone", () => {
    const hidden = originLabelsFmt({ ...AUTO, lines: { major: { dir: "in" }, labels: { bold: true } } }, true);
    expect(hidden.lines).toEqual({ major: { dir: "in" }, labels: { bold: true, show: false } });
  });

  it("shows them again when the next page shows them, and drops what that leaves empty", () => {
    const hidden = originLabelsFmt(AUTO, true);
    expect(originLabelsFmt(hidden, false)).toEqual(AUTO);
    const styled = originLabelsFmt({ ...AUTO, lines: { major: { dir: "in" }, labels: { bold: true, show: false } } }, false);
    expect(styled.lines).toEqual({ major: { dir: "in" }, labels: { bold: true } });
    expect(originLabelsFmt(AUTO, false)).toBe(AUTO);
  });

  it("patches the three axis formats, y2 explicitly, and clears them on the next page", () => {
    const first = originDividePatch(fmts, figureDivides(fig(["x", "y"]), fig(["y"])));
    expect(first.xFmt.lines?.labels?.show).toBe(false);
    expect(first.yFmt.lines?.labels?.show).toBe(false);
    expect(first.y2Fmt?.lines?.labels?.show).toBe(false);
    const next = originDividePatch(first, figureDivides(fig(), fig()));
    expect(next.xFmt.lines).toBeUndefined();
    expect(next.yFmt.lines).toBeUndefined();
    expect(next.y2Fmt?.lines).toBeUndefined();
  });

  it("changes nothing for a page that hides no numbers", () => {
    const out = originDividePatch(fmts, figureDivides(fig()));
    expect(out).toEqual(fmts);
  });
});
