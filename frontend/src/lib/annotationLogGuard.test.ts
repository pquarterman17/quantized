// F-505: a data-anchored note or line end that is zero or negative on a LOG axis has no place there, so it is not drawn
// (it used to be clamped to the axis edge, every one on top of the others). The export reads the same cases
// (tests/fixtures/wire/log_off_scale.json, tests/test_figure_logguard.py).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { annotationLayout, offLogScale, shapeOffLog } from "./annotationGeometry";
import { shapeLayout } from "./uplotShapes";
import type { Annotation } from "./types";

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "log_off_scale.json"), "utf8"),
) as { cases: { scale: "log" | "linear"; x: number; y: number; off: boolean }[] };

const plot = (scale: "log" | "linear") => {
  const sc = { distr: scale === "log" ? 3 : 1 };
  const ctx = {
    font: "", measureText: (t: string) => ({ width: t.length * 6 }) as TextMetrics,
  };
  return {
    ctx, bbox: { left: 0, top: 0, width: 100, height: 100 },
    valToPos: (v: number, key: string) => (key === "x" ? v : 100 - v),
    scales: { x: sc, y: sc },
  } as unknown as uPlot;
};

describe("a value with no place on a log axis", () => {
  it.each(F.cases)("$scale ($x, $y): off = $off, for the point, a note and a line end", (c) => {
    const u = plot(c.scale);
    expect(offLogScale(u, "x", c.x) || offLogScale(u, "y", c.y)).toBe(c.off);
    const note: Annotation = { id: "n", x: c.x, y: c.y, text: "t" };
    expect(annotationLayout(u, note, "11px mono") === null).toBe(c.off);
    const line = { x1: c.x, y1: c.y, x2: 5, y2: 5 };
    expect(shapeOffLog(u, line)).toBe(c.off);
    expect(shapeLayout(u, line) === null).toBe(c.off);
  });

  it("a page-anchored note or line is never off a log axis (its numbers are page fractions)", () => {
    const u = plot("log");
    expect(annotationLayout(u, { id: "p", x: 0, y: 0, text: "t", anchor: "page" }, "11px mono")).not.toBeNull();
    expect(shapeLayout(u, { x1: 0, y1: 0, x2: 1, y2: 1, anchor: "page" })).not.toBeNull();
  });

  it("a note outside the view but positive keeps its place, as on a linear axis", () => {
    const u = plot("log");
    expect(annotationLayout(u, { id: "n", x: 1, y: 1e-9, text: "t" }, "11px mono")).not.toBeNull();
  });
});
