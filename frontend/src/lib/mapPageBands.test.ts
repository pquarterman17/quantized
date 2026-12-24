import { describe, expect, it } from "vitest";
import { buildHeatmapImage } from "../components/Stage/mapRender";
import { normalize, type RGB, sampleColormap } from "./colormap";
import type { MapPayload } from "./mapdataFetch";
import { pagePaletteInUse, resolveCmap } from "./mapLook";
import { bandEdges, reverseBands, stepStops, type StepStops } from "./mapPageView";

const R: RGB = [255, 0, 0];
const G: RGB = [0, 255, 0];
const B: RGB = [0, 0, 255];
const paint = (levels: number[], colors: RGB[]) => {
  const stops = stepStops({ edges: bandEdges(levels, colors.length) as number[], levels, colors });
  return (v: number) => sampleColormap(stops, normalize(v, levels[0], levels[levels.length - 1], false) as number);
};

describe("banded page scale", () => {
  it("gives a value on a level the band above it, and the top level the last band", () => {
    const at = paint([-1, 0, 1, 2], [R, G, B]);
    expect([-1, -0.001, 0, 0.999, 1, 2].map(at)).toEqual([R, R, G, G, B, B]);
  });

  it("follows typed and log levels", () => {
    const at = paint([0.1, 1, 10, 100], [R, G, B]);
    expect([0.5, 0.9, 1.1, 9.9, 10.1, 99].map(at)).toEqual([R, R, G, G, B, B]);
  });

  it("is exact at every level of 600 even bands", () => {
    const colors = Array.from({ length: 600 }, (_, i): RGB => [i % 256, Math.floor(i / 256), 0]);
    const levels = Array.from({ length: 601 }, (_, i) => -0.3 + (i * 6.8) / 600);
    const at = paint(levels, colors);
    colors.forEach((c, i) => expect(at((levels[i] + levels[i + 1]) / 2)).toEqual(c));
  });

  it("refuses levels that do not fit the colours", () => {
    expect(bandEdges([0, 1], 2)).toBeNull();
    expect(bandEdges([0, 1, 1], 2)).toBeNull();
    expect(bandEdges([0, Number.NaN, 2], 2)).toBeNull();
  });

  it("keeps the levels and reverses the colours when the palette is reversed", () => {
    const bands = { edges: [0, 0.25, 1], levels: [0, 1, 4], colors: [R, G] };
    const want = { edges: [0, 0.25, 1], levels: [0, 1, 4], colors: [G, R] };
    expect(reverseBands(bands)).toEqual(want);
    const page = stepStops(bands);
    const look = { reverse: true };
    expect((resolveCmap("viridis", page, look) as StepStops).bands).toEqual(want);
    expect((pagePaletteInUse("viridis", page, { palette: look }) as StepStops).bands).toEqual(want);
    expect((resolveCmap("viridis", page, look) as StepStops).colourAt?.(1, 0, 4)).toEqual(R);
  });
});

// The cells as the canvas paints them: one row of values through `buildHeatmapImage`.
describe("a cell's band on screen is decided by its value against the stored levels", () => {
  const cells = (levels: number[], values: number[], lo = levels[0], hi = levels[levels.length - 1], log = false) => {
    const colors = [R, G, B].slice(0, levels.length - 1);
    const stops = stepStops({ edges: bandEdges(levels, colors.length) as number[], levels, colors });
    const p = { xAxis: values.map((_, i) => i), yAxis: [0], zGrid: [values] } as unknown as MapPayload;
    const { data } = buildHeatmapImage(p, lo, hi, log, stops);
    return values.map((_, i) => [...data.slice(4 * i, 4 * i + 3)]);
  };

  it("puts 0 below a level of 3.33e-16", () => {
    expect(cells([-4, 3.3306690738754696e-16, 4], [0, 3.3306690738754696e-16])).toEqual([R, G]);
  });

  it("puts 0 on a level of 0 in the upper band", () => {
    expect(cells([-4, 0, 4], [0])).toEqual([G]);
  });

  it("gives a cell on a level the band above, and the top level the last band", () => {
    expect(cells([-8, -7.333333333333333, 0.1, 8], [-7.333333333333333, 0.1, 8])).toEqual([G, B, B]);
  });

  it("follows the values under a log colour scale", () => {
    expect(cells([0.1, 1, 10, 40], [0.5, 1, 10, 40], 0.1, 40, true)).toEqual([R, G, B, B]);
  });

  it("scales the bands to limits the user has changed", () => {
    expect(cells([0, 1, 4], [1, 3], 0, 8)).toEqual([R, G]);
  });
});
