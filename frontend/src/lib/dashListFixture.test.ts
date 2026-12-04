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

import { dashPattern, dashSvg, evenDash, validDashList } from "./dashList";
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
  return { dash: def.dash ?? null, legend: dashSvg(style.line, style.dash) ?? null };
}

const fresh = () => ({
  rule:
    "A line's dash is one of Origin's kinds or a custom list of on / off lengths in points (lib/dashList.ts, calc/figure_dash.py). The canvas strokes with exactly these lengths (CSS px read as pt). The legend swatch draws them at 0.75. In the export the five newer kinds and a custom list are absolute points; dashed and dotted, which existed first, keep matplotlib's -- and : so no existing figure changes.",
  kinds: [...DASH_KINDS],
  pattern: Object.fromEntries(DASH_KINDS.filter((k) => k !== "solid" && k !== "custom").map((k) => [k, dashPattern(k)])),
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
  });

  it("a custom list is validated and an odd one repeats", () => {
    expect(dashPattern("custom", [5, 2, 1])).toEqual([5, 2, 1, 5, 2, 1]);
    expect(dashPattern("custom", [0, 1])).toBeUndefined();
    expect(dashPattern("custom")).toBeUndefined();
    expect(parseDashText("6 2, 1 2")).toEqual([6, 2, 1, 2]);
    expect(parseDashText("6 x")).toBeNull();
    expect(parseDashText("")).toBeNull();
  });

  it("the request carries the kind, and the list only for a custom line", () => {
    expect(request(CASES[3].style).series_styles?.[0]).toMatchObject({ line: "dashdot" });
    expect(request(CASES[3].style).series_styles?.[0]).not.toHaveProperty("dash");
    expect(request(CASES[8].style).series_styles?.[0]).toMatchObject({ line: "custom", dash: [6, 2, 1, 2] });
    expect(request(CASES[10].style).series_styles?.[0]).not.toHaveProperty("line");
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
