// Pass 17 U3: a value inside an elided stretch is drawn in the seam, and the plot now says so.
// The note comes from the ONE predicate (`lib/axisBreakCut`), is painted on the canvas and is the
// footnote of the export (`calc/axis_break_cut.py`); both read the counts and the note text of
// `tests/fixtures/wire/stat_value_cut.json` (Python half: `tests/test_stat_value_cut.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { geometryCutNote, geometryValues } from "../../lib/statBreaks";
import { lollipopGeometry, lollipopSeries, pairedGeometry, pairedSeries, sideViolinGeometry } from "../../lib/statDist3";
import type { RidgelineWire } from "../../lib/statRidgeline";
import { valuesInCut } from "../../lib/axisBreakCut";
import { draw } from "./statRender";
import { withValueBreaks } from "./statBreakStamp";

const here = dirname(fileURLToPath(import.meta.url));
type Case = { count: number; note: string; request: { data: number[][]; labels: string[]; dist3: { breaks: [number, number][] } }; response?: RidgelineWire };
const CASES = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_value_cut.json"), "utf-8")).cases as Record<"lollipopCut" | "pairedCut" | "halfCut", Case>;

const lollipop = () => {
  const c = CASES.lollipopCut;
  const series = lollipopSeries(c.request.data, "mean", "none", "sd");
  return { c, series, geo: lollipopGeometry(series, false, false) };
};
const paired = () => {
  const c = CASES.pairedCut;
  const series = pairedSeries(c.request.data[0], c.request.data[1]);
  return { c, series, geo: pairedGeometry(series, true, false, 0) };
};
const half = () => {
  const c = CASES.halfCut;
  return { c, geo: sideViolinGeometry(c.response!, [0, 1], ["right", "right"], "half", c.request.data, "median", { mean: true, rain: true }) };
};

describe("the note equals the fixture", () => {
  it.each([["lollipopCut", lollipop], ["pairedCut", paired], ["halfCut", half]] as const)("%s", (name, build) => {
    const { c, geo } = build();
    expect(valuesInCut(geometryValues(geo), c.request.dist3.breaks)).toHaveLength(CASES[name].count);
    expect(geometryCutNote(geo, c.request.dist3.breaks)).toBe(CASES[name].note);
    expect(geometryCutNote(geo, undefined)).toBeNull();
    expect(geometryCutNote(geo, [[100, 200]])).toBeNull();
  });
});

// ── the canvas painter, recorded ───────────────────────────────────────────
function recorder() {
  const texts: string[] = [];
  const noop = () => {};
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      return k === "fillText" ? (t: string) => texts.push(t) : noop;
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}
const paint = (data: Parameters<typeof draw>[2]) => {
  const { ctx, texts } = recorder();
  draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 700, clientHeight: 400 } as HTMLElement, data);
  return texts;
};

describe("the canvas shows the note on the stamped draw", () => {
  it("lollipop", () => {
    const { c, series } = lollipop();
    const base = { mode: "lollipop" as const, series, groups: c.request.data, labels: c.request.labels, valueLabel: "v" };
    expect(paint(withValueBreaks(base, c.request.dist3.breaks))).toContain(c.note);
    expect(paint(base)).not.toContain(c.note); // no breaks: nothing to say
    expect(paint(withValueBreaks(base, [[100, 200]])).some((t) => t.includes("elided stretch"))).toBe(false);
  });

  it("paired", () => {
    const { c, series } = paired();
    const base = { mode: "paired" as const, series, ci: true, labels: ["before", "after"] as [string, string], valueLabel: "v" };
    expect(paint(withValueBreaks(base, c.request.dist3.breaks))).toContain(c.note);
    expect(paint(base)).not.toContain(c.note);
  });

  it("half violin", () => {
    const { c } = half();
    const base = {
      mode: "sideviolin" as const, wire: c.response!, style: "half" as const, positions: [0, 1], sides: ["right", "right"] as ("left" | "right")[],
      slotLabels: ["G", "H"], levels: [], groups: c.request.data, labels: c.request.labels, bw: "scott" as const,
      innerMarks: "median" as const, meanMarker: true, rain: true, valueLabel: "v",
    };
    expect(paint(withValueBreaks(base, c.request.dist3.breaks))).toContain(c.note);
    expect(paint(base)).not.toContain(c.note);
  });
});
