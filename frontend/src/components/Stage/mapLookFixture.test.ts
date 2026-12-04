// A 2-D map's LOOK (palette extras and colour bar), screen == export, pinned as a SHARED wire fixture
// (`tests/fixtures/wire/map_look.json`, asserted by `tests/test_export_map_look.py`).
//
// Each case states the exact /api/export/map-figure body MapStage's export sends, beside what the canvas paints for the
// cells of the grid's first row (`buildHeatmapImage`: RGBA, alpha 0 = no colour) and, where the case saves a colour bar,
// what the canvas draws on it (side, shown, title, the tick labels of a saved step). The backend half renders the body
// and requires the heatmap's colours and the bar to equal them.
//
// Regenerate only after a DELIBERATE rule change:
//   MAP_LOOK_FIXTURE_WRITE=1 npx vitest run src/components/Stage/mapLookFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { ColormapName, RGB } from "../../lib/colormap";
import { type MapLook, paintLook, paintRgb, resolveBar, resolveCmap } from "../../lib/mapLook";
import { hasLinesOf, tierWidth } from "../../lib/mapLookContour";
import type { MapPayload } from "../../lib/mapdataFetch";
import { barLabel, barTicks } from "./mapColorbarLook";
import { contoursOf, mapFigureBody, type MapExportView } from "./mapFigureExport";
import { bandColours } from "./mapContourPaint";
import { buildHeatmapImage, effectiveColorLimits, minPositive } from "./mapRender";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "tests", "fixtures", "wire", "map_look.json");
const OFF = { on: false, levelCount: 8, scale: "linear" as const };

/** Two rows of `row` (a missing cell is null), x = 0..n-1. */
function grid(row: (number | null)[]): MapPayload {
  const finite = row.filter((v): v is number => v !== null);
  return {
    xAxis: row.map((_, i) => i), yAxis: [0, 1], zGrid: [row, row],
    xLabel: "X", xUnit: "mm", yLabel: "Y", yUnit: "s", zLabel: "I", zUnit: "cts",
    zMin: Math.min(...finite), zMax: Math.max(...finite),
  };
}

interface Case {
  name: string;
  row: (number | null)[];
  colormap: ColormapName;
  look?: MapLook;
  logZ?: boolean;
  limits?: [number, number] | null;
  page?: RGB[];
  /** The ramp is exactly the canvas's (own or sampled stops): the colours must agree, not only the name. */
  exact: boolean;
  /** The map's old Contour toggle (no kind saved). */
  contourOn?: boolean;
}

const RAMP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const CASES: Case[] = [
  { name: "no look: unchanged", row: RAMP, colormap: "viridis", exact: false },
  { name: "plasma", row: RAMP, colormap: "viridis", look: { palette: { name: "plasma" } }, exact: true },
  { name: "jet reversed", row: RAMP, colormap: "viridis", look: { palette: { name: "jet", reverse: true } }, exact: true },
  { name: "viridis reversed is matplotlib's viridis_r", row: RAMP, colormap: "viridis", look: { palette: { reverse: true } }, exact: false },
  { name: "rdbu reversed is RdBu", row: RAMP, colormap: "rdbu", look: { palette: { reverse: true } }, exact: false },
  {
    name: "own stops, reversed, one off the ends", row: RAMP, colormap: "viridis", exact: true,
    look: { palette: { reverse: true, stops: [{ at: 0.2, color: "#ff0000" }, { at: 0.5, color: "#ffffff" }, { at: 1, color: "#0000ff" }] } },
  },
  { name: "imported page colours reversed", row: RAMP, colormap: "viridis", page: [[255, 0, 0], [0, 255, 0], [0, 0, 255]], look: { palette: { reverse: true } }, exact: true },
  {
    name: "colours under, over and for missing cells", row: [-1, 2, 5, null, 8, 11], colormap: "viridis", limits: [2, 8], exact: false,
    look: { palette: { name: "plasma", under: "#ff00ff", over: "#00ff00", bad: "#ffcc00" } },
  },
  { name: "only an under colour: the top still saturates", row: [-1, 2, 5, 8, 11], colormap: "viridis", limits: [2, 8], exact: false, look: { palette: { name: "plasma", under: "#ff00ff" } } },
  { name: "centred on 3", row: RAMP, colormap: "viridis", look: { palette: { name: "coolwarm", centre: 3 } }, exact: true },
  { name: "centre outside the range is ignored", row: RAMP, colormap: "viridis", look: { palette: { name: "coolwarm", centre: 30 } }, exact: true },
  { name: "log scale, centred on 10", row: [0, 1, 3, 10, 30, 100, 1000], colormap: "viridis", logZ: true, look: { palette: { name: "coolwarm", centre: 10, bad: "#ffcc00" } }, exact: true },
  { name: "lines only, from the palette, thick every 2nd", row: RAMP, colormap: "viridis", look: { palette: { name: "plasma" }, kind: "lines", levels: { count: 5, minor: 1 }, lines: { width: 2, every: 2, labels: true, digits: 1 } }, exact: true },
  { name: "filled bands from a typed list", row: RAMP, colormap: "viridis", look: { palette: { name: "plasma" }, kind: "filled", levels: { mode: "list", list: [0, 2, 5, 10] } }, exact: true },
  { name: "filled with dashed one-colour lines from a step", row: RAMP, colormap: "viridis", look: { palette: { name: "plasma" }, kind: "filledLines", levels: { mode: "step", from: 0, to: 10, step: 2.5 }, lines: { colour: "#ff0000", dash: "dashed", labels: true, size: 14, labelColour: "#0000ff" } }, exact: true },
  { name: "heat map with ink lines", row: RAMP, colormap: "viridis", look: { palette: { name: "plasma" }, kind: "heatLines", levels: { count: 4 } }, exact: true },
  { name: "log scale: log-spaced lines of log10 data", row: [1, 3, 10, 30, 100, 1000], colormap: "viridis", logZ: true, look: { palette: { name: "plasma" }, kind: "lines", levels: { count: 4 }, lines: { labels: true } }, exact: true },
  { name: "filled bands beyond the range take the under and over colours", row: [-3, 0, 3, 6, 9, 12], colormap: "viridis", limits: [2, 8], look: { palette: { name: "plasma", under: "#ff00ff", over: "#00ff00" }, kind: "filled", levels: { mode: "step", from: -3, to: 12, step: 3 } } as MapLook, exact: true },
  { name: "filled: the first and last band reach the data's own lowest and highest value", row: RAMP, colormap: "viridis", look: { palette: { name: "plasma" }, kind: "filled", levels: { mode: "list", list: [2, 5] } }, exact: true },
  { name: "filled with lines: no line and no label at the data's extremes", row: RAMP, colormap: "viridis", look: { palette: { name: "plasma" }, kind: "filledLines", levels: { mode: "list", list: [3, 6] }, lines: { labels: true, digits: 2 } }, exact: true },
  { name: "the band bar is ticked at the major levels, in the bar's number format", row: RAMP, colormap: "viridis", look: { palette: { name: "plasma" }, kind: "filled", levels: { count: 5 }, bar: { format: "fixed", digits: 1 } }, exact: true },
  { name: "a dash follows the width of its tier", row: RAMP, colormap: "viridis", look: { palette: { name: "plasma" }, kind: "lines", levels: { count: 3, minor: 1 }, lines: { dash: "dashdot", width: 4 } }, exact: true },
  { name: "the old Contour toggle exports its lines", row: RAMP, colormap: "viridis", contourOn: true, exact: false },
  { name: "bar hidden", row: RAMP, colormap: "viridis", look: { bar: { show: false } }, exact: false },
  { name: "bar on the left, own title", row: RAMP, colormap: "viridis", look: { bar: { side: "left", title: "Counts", length: 60 } }, exact: false },
  { name: "bar on top, step 2, fixed 1 decimal", row: RAMP, colormap: "viridis", limits: [0, 10], look: { bar: { side: "top", step: 2, format: "fixed", digits: 1 } }, exact: false },
  { name: "bar at the bottom, scientific, bold", row: RAMP, colormap: "viridis", limits: [0, 10], look: { bar: { side: "bottom", step: 5, format: "scientific", digits: 1, bold: true, size: 20 } }, exact: false },
];

function build(c: Case) {
  const p = grid(c.row);
  const view: MapExportView = {
    cmap: c.colormap, palette: c.page, look: c.look, logZ: c.logZ === true, colorLimits: c.limits ?? null, contour: { ...OFF, on: c.contourOn === true },
  };
  const body = mapFigureBody(p, view, { fmt: "svg", style: "default", title: "", filename: "m" });
  const limits = effectiveColorLimits(c.limits ?? null, c.logZ ? minPositive(p.zGrid) : p.zMin, p.zMax, c.logZ === true) as [number, number];
  const pageUse = c.page && c.colormap === "viridis" ? c.page : null;
  const cmap = c.look?.palette ? resolveCmap(c.colormap, pageUse, c.look.palette) : (pageUse ?? c.colormap);
  const img = buildHeatmapImage(p, limits[0], limits[1], c.logZ === true, cmap, paintLook(c.look?.palette));
  const rgba: number[][] = [];
  for (let i = 0; i < c.row.length; i++) {
    const at = ((p.yAxis.length - 1) * p.xAxis.length + i) * 4; // the first data row is the last texel row
    rgba.push([img.data[at], img.data[at + 1], img.data[at + 2], img.data[at + 3]]);
  }
  const bar = resolveBar(c.look?.bar);
  const barInfo = bar
    ? {
        show: bar.show, side: bar.side,
        title: bar.title ?? (c.logZ ? "I (cts) — log" : "I (cts)"),
        ...(bar.step !== null && !c.logZ ? { labels: barTicks(limits[0], limits[1], false, 100, bar).map((t) => t.label) } : {}),
      }
    : null;
  const spec = contoursOf(p, view);
  const pl = paintLook(c.look?.palette);
  const rgb = (v: number) => paintRgb(v, limits[0], limits[1], c.logZ === true, cmap, pl);
  const contour =
    spec && spec.kind !== "heat"
      ? {
          kind: spec.kind,
          levels: spec.levels,
          tiers: spec.tiers,
          widths: spec.tiers.map((t) => tierWidth(spec.width, t)),
          dashes: spec.dashes,
          alpha: spec.alpha,
          fill: spec.fill,
          bands: spec.fill ? bandColours(spec, { cmap, lo: limits[0], hi: limits[1], logZ: c.logZ === true, paint: pl }) : null,
          lineColours: hasLinesOf(spec.kind) ? spec.levels.map((v) => spec.colour ?? (spec.palette ? rgb(v) : null)) : null,
          labels: spec.labels ? spec.labels.texts.filter(Boolean) : null,
          barTickText: spec.fill ? spec.majors.filter((v) => v >= limits[0] && v <= limits[1]).map((v) => barLabel(v, resolveBar(c.look?.bar ?? {}) as NonNullable<ReturnType<typeof resolveBar>>, false)) : null,
        }
      : null;
  return { name: c.name, exact: c.exact, request: body, rgba, bar: barInfo, contour };
}

describe("map look wire fixture", () => {
  const cases = CASES.map(build);
  if (process.env.MAP_LOOK_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify({ cases }, null, 2)}\n`);
  const saved = JSON.parse(readFileSync(FIXTURE, "utf-8")) as { cases: typeof cases };

  it("pins every case", () => {
    expect(saved.cases).toEqual(JSON.parse(JSON.stringify(cases)));
  });

  it("an unset look sends exactly what a map without one always sent", () => {
    const plain = cases[0].request;
    expect(plain.cmap).toBe("viridis");
    expect(plain.look).toBeUndefined();
  });

  it("a bar's ticks follow the saved step and format", () => {
    const bar = resolveBar({ step: 2, format: "fixed", digits: 1 }) as NonNullable<ReturnType<typeof resolveBar>>;
    expect(barTicks(0, 10, false, 100, bar).map((t) => t.label)).toEqual(["0.0", "2.0", "4.0", "6.0", "8.0", "10.0"]);
    expect(barLabel(1500, { ...bar, format: "scientific", digits: 1 }, false)).toBe("1.5e+3");
  });
});

describe("an untouched map is drawn exactly as before", () => {
  it("the heatmap raster does not change when the look is null or has no palette extras", () => {
    const p = grid([0, 1, 2, null, 4, 5]);
    const plain = buildHeatmapImage(p, 0, 5, false, "viridis");
    expect(Array.from(buildHeatmapImage(p, 0, 5, false, "viridis", null).data)).toEqual(Array.from(plain.data));
    expect(Array.from(buildHeatmapImage(p, 0, 5, false, "viridis", paintLook({ reverse: true })).data)).toEqual(Array.from(plain.data));
  });

  it("a missing cell is transparent until the look gives it a colour", () => {
    const p = grid([0, null, 5]);
    const at = (look: ReturnType<typeof paintLook>) => Array.from(buildHeatmapImage(p, 0, 5, false, "viridis", look).data.slice(16, 20));
    expect(at(null)[3]).toBe(0);
    expect(at(paintLook({ bad: "#ffcc00" }))).toEqual([255, 204, 0, 255]);
  });
});
