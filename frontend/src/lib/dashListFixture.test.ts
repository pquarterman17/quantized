// The dash list (plan item 55, C4), screen == export, pinned as a SHARED wire fixture
// (`tests/fixtures/wire/dash_list.json`): the table of Origin's kinds in points, the validation of a custom list,
// and per style the request the app sends and the dash the canvas strokes with. The Python twin
// (`calc/figure_dash.py`, asserted by `tests/test_export_dash_list.py`) must hold the same table and validation, and
// the exported line must carry the same lengths in points (the legacy "dashed" / "dotted" keep matplotlib's own).
//
// Regenerate only after a DELIBERATE rule change:
//   DASH_FIXTURE_WRITE=1 npx vitest run src/lib/dashListFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type uPlot from "uplot";
import { beforeAll, describe, expect, it } from "vitest";

import { dashPattern, dashSvg, evenDash, originDashList, validDash, validDashList } from "./dashList";
import { DASH_KINDS, parseDashText } from "./dashListUi";
import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { loadMarks } from "./marksLoader";
import { buildColumns, composeDisplayPayload, effectiveChannels } from "./plotdata";
import { sanitizeExportSeriesStyles } from "./publicationStyles";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset, SeriesStyle } from "./types";
import { buildSeriesDefs } from "./uplotSeries";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "dash_list.json");
const COLORS = { accentColor: "#00f", inkColor: "#eef0f6", inkDimColor: "#888", isDarkBg: true };
const X = [0, 1, 2, 3, 4, 5];
const Y = [1, 2, 1.5, 3, 2.5, 4];
const DS: Dataset = { id: "d1", name: "dash", data: { time: X, values: X.map((_, r) => [Y[r]]), labels: ["S"], units: ["au"], metadata: {} } };

const LEGACY = ["dashed", "dotted"];
const ORIGIN_KINDS = DASH_KINDS.filter((k) => k !== "solid" && k !== "custom");
const WIDTHS = [0.25, 0.75, 1, 1.5, 2, 3, 4, 6];
const LISTS: unknown[] = [[6, 2], [3, 2, 1], [1], [0], [-1, 2], [1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 8, 9], [51, 1], [Infinity, 1], ["a"], [], "6 2", null];

const CASES: { name: string; style: SeriesStyle }[] = [
  { name: "solid", style: { color: "#3366cc", line: "solid" } },
  { name: "dash (the kind that existed)", style: { color: "#3366cc", line: "dashed", width: 2 } },
  { name: "dot (the kind that existed)", style: { color: "#3366cc", line: "dotted", width: 2 } },
  { name: "dash dot", style: { color: "#3366cc", line: "dashdot", width: 2 } },
  { name: "dash dot dot", style: { color: "#3366cc", line: "dashdotdot", width: 1.5 } },
  { name: "short dash", style: { color: "#3366cc", line: "shortdash", width: 3 } },
  { name: "short dot", style: { color: "#3366cc", line: "shortdot" } },
  { name: "short dash dot", style: { color: "#3366cc", line: "shortdashdot", width: 2 } },
  { name: "a custom list", style: { color: "#cc3311", line: "custom", dash: [6, 2, 1, 2], width: 2 } },
  { name: "a custom list of odd length repeats", style: { color: "#cc3311", line: "custom", dash: [5, 2, 1], width: 2 } },
  { name: "a custom line with no list draws solid", style: { color: "#cc3311", line: "custom", width: 2 } },
  { name: "an imported dash: Origin's lengths at 2 pt", style: { color: "#3366cc", line: "dashed", dash: "origin", width: 2 } },
  { name: "an imported dot: Origin's lengths at 1.5 pt (the default width)", style: { color: "#3366cc", line: "dotted", dash: "origin" } },
  { name: "an imported dash on a 10 pt line", style: { color: "#3366cc", line: "dashed", dash: "origin", width: 10 } },
  { name: "the marker means nothing on another kind", style: { color: "#3366cc", line: "dashdot", dash: "origin", width: 2 } },
  { name: "the marker means nothing on a solid line", style: { color: "#3366cc", line: "solid", dash: "origin", width: 2 } },
];

const viewOf = (style: SeriesStyle): PlotView => ({ ...defaultPlotView(), yKeys: [0], seriesStyles: { 0: style } });
function request(style: SeriesStyle) {
  const doc = createFigureDocument({ id: "w1", name: "A", datasetId: "d1", view: viewOf(style) });
  return buildFigureSpecFromDocument(doc, DS, "dash-list", { fmt: "svg" });
}
function canvas(style: SeriesStyle) {
  const view = viewOf(style);
  const channels = effectiveChannels(DS.data, view.yKeys, view.xKey, DS.channelRoles, view.seriesOrder);
  const payload = composeDisplayPayload(buildColumns(DS.data, null, view.xKey, channels), {
    id: DS.id, waterfall: 0, dropped: new Set(), excludedDisplay: "hide",
    fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null,
  });
  const def = buildSeriesDefs(payload, { seriesStyles: [style] }, ["S"], true, COLORS).series[1] as uPlot.Series;
  return { dash: def.dash ?? null, legend: dashSvg(style.line, style.dash, 0.75, style.width ?? 1.5) ?? null };
}

const fresh = () => ({
  rule:
    "A line's dash is one of Origin's kinds or a custom list of on / off lengths in points (lib/dashList.ts, calc/figure_dash.py). The canvas strokes with exactly these lengths (CSS px read as pt). The five newer kinds take Origin's own lengths (docs/origin_re/specimens_w52.md section 5), which grow with the line width: `origin` is the table at several widths. The legend swatch draws them at 0.75. In the export the five newer kinds and a custom list are absolute points; dashed and dotted, which existed first, keep matplotlib's -- and : so no existing figure changes, unless the style carries the marker dash = origin (an imported curve): then they draw Origin's lengths at the line's width, like the newer kinds.",
  kinds: [...DASH_KINDS],
  pattern: Object.fromEntries(LEGACY.map((k) => [k, dashPattern(k)])),
  origin: Object.fromEntries(ORIGIN_KINDS.map((k) => [k, Object.fromEntries(WIDTHS.map((w) => [String(w), originDashList(k, w)]))])),
  lists: LISTS.map((l) => ({ list: l as never, valid: validDashList(l), even: validDashList(l) ? evenDash(l) : null })),
  cases: CASES.map((c) => ({ name: c.name, request: request(c.style), canvas: canvas(c.style) })),
});

beforeAll(async () => {
  await loadMarks();
});

describe("dash list, screen == export (shared wire fixture)", () => {
  it("the kinds keep the lengths the canvas always drew for dashed and dotted", () => {
    expect(dashPattern("dashed")).toEqual([8, 4]);
    expect(dashPattern("dotted")).toEqual([2, 4]);
    expect(dashPattern("solid")).toBeUndefined();
    expect(dashSvg("dashed")).toBe("6 3"); // the legend's old literals
    expect(dashSvg("dotted")).toBe("1.5 3");
    for (const w of [0.5, 2, 5]) expect(dashPattern("dashed", undefined, w)).toEqual([8, 4]); // the width never moves them
  });

  it("the newer kinds are Origin's measured lengths at 1, 2 and 4 pt, floored below and proportional above", () => {
    expect(originDashList("dashdot", 1)).toEqual([6.6, 2, 2, 2.1]);
    expect(originDashList("dashdot", 2)).toEqual([13.2, 5.2, 3.5, 5.2]);
    expect(originDashList("dashdot", 4)).toEqual([25.7, 10, 6.8, 10]);
    expect(originDashList("shortdash", 0.25)).toEqual([3, 1.7]); // the floor of a thin line
    expect(originDashList("shortdash", 8)).toEqual([21.6, 16]); // twice the 4 pt lengths
    expect(originDashList("shortdot", 3)).toEqual([3.15, 3.15]); // between 2 and 4 pt
    expect(originDashList("solid", 2)).toBeUndefined();
    expect(dashPattern("shortdash", undefined, 2)).toEqual([5.5, 4.2]);
    expect(dashSvg("shortdash", undefined, 0.5, 4)).toBe("5.4 4");
  });

  it("a custom list is validated and an odd one repeats", () => {
    expect(dashPattern("custom", [5, 2, 1])).toEqual([5, 2, 1, 5, 2, 1]);
    expect(dashPattern("custom", [0, 1])).toBeUndefined();
    expect(dashPattern("custom")).toBeUndefined();
    expect(parseDashText("6 2, 1 2")).toEqual([6, 2, 1, 2]);
    expect(parseDashText("6 x")).toBeNull();
    expect(parseDashText("")).toBeNull();
  });

  it("the marker draws Origin's lengths at the line's width, on dashed and dotted only", () => {
    expect(dashPattern("dashed", "origin", 2)).toEqual([11.2, 10.3]);
    expect(dashPattern("dotted", "origin", 4)).toEqual([6.8, 18]);
    expect(dashPattern("dashed", "origin", 10)).toEqual([54.25, 49.75]); // past 50 pt: not a custom list, so no limit
    expect(dashPattern("dashed", [3, 1], 2)).toEqual([8, 4]); // a list belongs to custom only
    expect(dashPattern("dashdot", "origin", 2)).toEqual(dashPattern("dashdot", undefined, 2));
    expect(dashPattern("solid", "origin", 2)).toBeUndefined();
    expect(dashPattern("custom", "origin")).toBeUndefined();
    expect(validDash("dashed", "origin")).toBe(true);
    expect(validDash("dotted", "origin")).toBe(true);
    for (const line of ["solid", "dashdot", "shortdash", "none", undefined]) expect(validDash(line, "origin")).toBe(false);
    for (const bad of ["Origin", "origin ", 1, true, ["origin"], null]) expect(validDash("dashed", bad)).toBe(false);
    expect(validDash("custom", [6, 2])).toBe(true);
    expect(validDash("custom", "origin")).toBe(false);
    expect(validDash("dashed", [6, 2])).toBe(false);
  });

  it("the request carries the kind, and the list only for a custom line", () => {
    expect(request(CASES[3].style).series_styles?.[0]).toMatchObject({ line: "dashdot" });
    expect(request(CASES[3].style).series_styles?.[0]).not.toHaveProperty("dash");
    expect(request(CASES[8].style).series_styles?.[0]).toMatchObject({ line: "custom", dash: [6, 2, 1, 2] });
    expect(request(CASES[10].style).series_styles?.[0]).not.toHaveProperty("line");
    // the marker rides the same key, on dashed / dotted only
    expect(request(CASES[11].style).series_styles?.[0]).toMatchObject({ line: "dashed", dash: "origin" });
    expect(request(CASES[12].style).series_styles?.[0]).toMatchObject({ line: "dotted", dash: "origin" });
    expect(request(CASES[14].style).series_styles?.[0]).not.toHaveProperty("dash");
    expect(request(CASES[15].style).series_styles?.[0]).not.toHaveProperty("dash");
  });

  it("a saved figure keeps every kind this build draws, and nothing else", () => {
    const line = (v: unknown) => sanitizeExportSeriesStyles([{ color: "#123456", line: v }])?.[0]?.line;
    for (const k of [...DASH_KINDS, "none"]) expect(line(k)).toBe(k);
    for (const bad of ["bad", "dash", "dashed ", "shortdashdotdot", "", 3, ["dashed"], null]) expect(line(bad)).toBeUndefined();
  });

  it("matches the committed wire fixture", () => {
    const want = fresh();
    if (process.env.DASH_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(want, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8"))).toEqual(JSON.parse(JSON.stringify(want)));
  });
});
