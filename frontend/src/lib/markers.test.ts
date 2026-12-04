import { describe, expect, it } from "vitest";

import { FILLED_SHAPES, MIN_MARKER_PX, markerDecision, seriesPoints, markerPaths, markerSubpaths, seriesTrace } from "./markers";
import { MARKER_SHAPES } from "./markerShapes";
import type { DefaultTrace } from "./types";

describe("markerSubpaths", () => {
  it("square is one closed 4-point polygon around the centre", () => {
    const sub = markerSubpaths("square", 10, 20, 4);
    expect(sub).toHaveLength(1);
    expect(sub[0]).toEqual([
      [6, 16],
      [14, 16],
      [14, 24],
      [6, 24],
    ]);
  });

  it("diamond has its vertices on the axes, a square of the same size turned 45 degrees (a corner is 1.41 r out)", () => {
    const q = 5 * Math.SQRT2;
    expect(markerSubpaths("diamond", 0, 0, 5)).toEqual([
      [[0, -q], [q, 0], [0, q], [-q, 0]],
    ]);
  });

  it("plus and cross are two open segments", () => {
    expect(markerSubpaths("plus", 0, 0, 2)).toHaveLength(2);
    expect(markerSubpaths("cross", 0, 0, 2)).toHaveLength(2);
    expect(markerSubpaths("star", 0, 0, 2)).toHaveLength(4); // asterisk = 4 lines
  });

  it("circle yields no subpaths (uPlot draws it)", () => {
    expect(markerSubpaths("circle", 0, 0, 5)).toEqual([]);
  });
});

describe("markerPaths", () => {
  it("returns undefined for circle (use the built-in renderer)", () => {
    expect(markerPaths("circle", 6)).toBeUndefined();
  });
  it("returns a path-builder function for other shapes", () => {
    expect(typeof markerPaths("square", 6)).toBe("function");
  });
});

describe("shape metadata", () => {
  it("every shape has a labelled option", () => {
    const labelled = new Set(MARKER_SHAPES.map((m) => m.value));
    for (const s of ["circle", "square", "triangle", "downtriangle", "diamond", "plus", "cross", "star"]) {
      expect(labelled.has(s as never)).toBe(true);
    }
  });
  it("only the closed glyphs are marked filled", () => {
    expect([...FILLED_SHAPES].sort()).toEqual(["diamond", "downtriangle", "square", "triangle"]);
  });
});

// The ONE marker rule three renderers share: the canvas (`seriesPoints`), the
// legend swatch (`Stage/LegendSample.tsx`) and — by construction — the
// publication export (`exportStyles.buildExportStyles`, which emits a marker
// only for an explicit `style.marker`). The legend used to restate it and drifted:
// with P3.3's cycle on and an ambient Scatter / Line + markers trace it drew
// circle/square/triangle from `style.markerShape` while the canvas drew three
// plain 5px circles and the PDF drew none.
describe("markerDecision — the shared marker rule", () => {
  const traces: DefaultTrace[] = ["Line", "Line + markers", "Scatter", "Step"];

  it("an EXPLICIT marker honours markerShape/markerSize, whatever the trace", () => {
    for (const trace of traces) {
      expect(markerDecision({ marker: true, markerShape: "star", markerSize: 11 }, trace)).toEqual({
        show: true,
        shape: "star",
        size: 11,
      });
      // Defaults when only `marker` is set.
      expect(markerDecision({ marker: true }, trace)).toEqual({ show: true, shape: "circle", size: 5 });
    }
  });

  it("the AMBIENT Scatter / Line + markers trace is a plain 5px circle and reads neither field", () => {
    // This is the export-parity line: `buildExportStyles` emits no marker at all
    // for a series without `style.marker`, so a shape or size taken from here
    // would be drawn on screen and dropped from the PDF.
    for (const trace of ["Scatter", "Line + markers"] as DefaultTrace[]) {
      expect(markerDecision(undefined, trace)).toEqual({ show: true, shape: "circle", size: 5 });
      expect(markerDecision({ markerShape: "star", markerSize: 11 }, trace)).toEqual({
        show: true,
        shape: "circle",
        size: 5,
      });
      // `marker: false` with a stored shape/size — reachable from SeriesStyleCard
      // when "Markers" is unticked.
      expect(markerDecision({ marker: false, markerShape: "diamond", markerSize: 9 }, trace)).toEqual({
        show: true,
        shape: "circle",
        size: 5,
      });
    }
  });

  it("an `explicit` style is filled by no trace: no marker unless it sets one", () => {
    for (const trace of traces) {
      expect(seriesTrace({ explicit: true }, trace)).toBe("Line");
      expect(markerDecision({ explicit: true }, trace).show).toBe(false);
      expect(markerDecision({ explicit: true, marker: true }, trace).show).toBe(true);
      // Older saved styles carry no flag and keep the default trace.
      expect(seriesTrace({}, trace)).toBe(trace);
      expect(seriesTrace({ explicit: false }, trace)).toBe(trace);
    }
  });

  it("Line and Step draw no markers without an explicit one", () => {
    for (const trace of ["Line", "Step"] as DefaultTrace[]) {
      expect(markerDecision(undefined, trace).show).toBe(false);
      expect(markerDecision({ markerShape: "star" }, trace).show).toBe(false);
    }
  });
});

describe("tiny marker sizes never give a negative radius", () => {
  // uPlot draws a circle at radius (size - points.width) / 2, width defaulting
  // to 1: a size of 0.5 (Origin SOP_meas Graph14 L5 / Graph65 L6) threw.
  for (const size of [0, 0.5, 1]) {
    it(`size ${size} is raised to the minimum and leaves a positive radius`, () => {
      const d = markerDecision({ marker: true, markerSize: size }, "Line");
      expect(d.size).toBe(MIN_MARKER_PX);
      const pts = seriesPoints({ marker: true, markerSize: size }, "Line", "#000");
      expect(pts.show).toBe(true);
      expect((pts.size as number) - 1).toBeGreaterThan(0); // uPlot's default points.width
    });
  }

  it("leaves a size above the minimum alone", () => {
    expect(markerDecision({ marker: true, markerSize: 7 }, "Line").size).toBe(7);
  });
});
