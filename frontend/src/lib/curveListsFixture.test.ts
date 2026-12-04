// Curve lists (wave 53): the colours, dashes and symbols that curves take in turn, screen == export. The canvas' strokes and dashes
// (real hook, real series builder) are recorded with the export request in `tests/fixtures/wire/curve_lists.json`;
// `tests/test_export_curve_lists.py` posts each request and checks matplotlib draws the same.
// Regenerate after a DELIBERATE change: CURVE_LISTS_FIXTURE_WRITE=1 npx vitest run src/lib/curveListsFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderHook } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { useRampedStyles } from "../components/Stage/useSeriesRamp";
import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { buildColumns, composeDisplayPayload, effectiveChannels, type PlotPayload } from "./plotdata";
import { defaultPlotView, type PlotView } from "./plotview";
import { loadMarks } from "./marksLoader";
import type { Dataset, SeriesStyle } from "./types";
import { buildSeriesDefs } from "./uplotSeries";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "curve_lists.json");
const COLORS = { accentColor: "#00f", inkColor: "#eef0f6", inkDimColor: "#888", isDarkBg: true };
const T = [0, 1, 2, 3];
const ds: Dataset = {
  id: "d1", name: "lists",
  data: { time: T, values: T.map((t) => [t, t + 1, t + 2, t + 3, t + 4]), labels: ["a", "b", "c", "d", "e"], units: ["", "", "", "", ""], metadata: {} },
};

interface Case { name: string; view: Partial<PlotView> }
const CASES: Case[] = [
  { name: "colours, dashes and symbols in turn over five curves", view: { seriesRamp: { colors: ["#cc3311", "#0077bb", "#009988"], dashes: ["solid", "dashed", "dotted", "dashdot"], symbols: ["square", "hexagon"] }, seriesStyles: { 0: { marker: true }, 1: { marker: true }, 2: { marker: true } } } },
  { name: "a curve's own colour, dash and symbol win over the lists", view: { seriesRamp: { colors: ["#cc3311", "#0077bb"], dashes: ["dashed", "dotted"], symbols: ["diamond"] }, seriesStyles: { 1: { marker: true, color: "#88aadd", line: "solid", markerShape: "star" }, 0: { marker: true } } } },
  { name: "a dash list alone leaves the palette colours", view: { seriesRamp: { dashes: ["dotted", "dashed"] } } },
];
const viewOf = (c: Case): PlotView => ({ ...defaultPlotView(), ...c.view });

beforeAll(async () => { await loadMarks(); });

function canvas(c: Case) {
  const view = viewOf(c);
  const { result } = renderHook(() => useRampedStyles(view, ds, undefined));
  const styles: Record<number, SeriesStyle> = result.current;
  const channels = effectiveChannels(ds.data, view.yKeys, view.xKey, ds.channelRoles, view.seriesOrder);
  const payload: PlotPayload = composeDisplayPayload(buildColumns(ds.data, null, view.xKey, channels), {
    id: ds.id, waterfall: 0, dropped: new Set(), excludedDisplay: "hide", fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null,
  });
  const styleList = payload.series.map((_, i) => styles[channels[i]]);
  const { series } = buildSeriesDefs(payload, { seriesStyles: styleList }, channels.map(String), true, COLORS);
  return { series, styleList };
}
const request = (c: Case) => buildFigureSpecFromDocument(createFigureDocument({ id: "w1", name: "A", datasetId: "d1", view: viewOf(c) }), ds, "lists", { fmt: "svg" });
const truth = (c: Case) => { const { series, styleList } = canvas(c); return styleList.map((s, i) => ({ color: series[i + 1].stroke as string, dashed: !!series[i + 1].dash, line: s?.line ?? "solid", shape: s?.markerShape ?? null })); };
const fresh = () => ({ cases: CASES.map((c) => ({ name: c.name, request: request(c), canvas: truth(c) })) });

describe("curve lists, screen == export (shared wire fixture)", () => {
  it("curve i takes entry i modulo the length, and the export request carries what the canvas drew", () => {
    const t = truth(CASES[0]);
    expect(t.map((s) => s.line)).toEqual(["solid", "dashed", "dotted", "dashdot", "solid"]);
    expect([t[0].shape, t[2].shape, t[4].shape]).toEqual(["square", "square", "square"]); // entry 2 is a kind: it carries its older glyph
    const sent = request(CASES[0]).series_styles ?? [];
    expect(sent.map((s) => s?.color)).toEqual(t.map((s) => s.color));
    expect(sent.map((s) => s?.line ?? "solid")).toEqual(t.map((s) => s.line));
    expect(t.slice(0, 3).map((s) => s.color)).toEqual(["#cc3311", "#0077bb", "#009988"]);
  });

  it("an own value wins; a dash list alone keeps the palette colours", () => {
    const own = truth(CASES[1]);
    expect(own[1]).toMatchObject({ color: "#88aadd", line: "solid", shape: "star" });
    expect(own[0]).toMatchObject({ color: "#cc3311", line: "dashed" });
    expect(own[3]).toMatchObject({ color: "#0077bb", line: "dotted" }); // entry 3 modulo 2
    expect(truth(CASES[2]).map((s) => s.dashed)).toEqual([true, true, true, true, true]);
  });

  it("matches the committed wire fixture", () => {
    const want = fresh();
    if (process.env.CURVE_LISTS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(want, null, 2)}
`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf-8"))).toEqual(JSON.parse(JSON.stringify(want)));
  });
});
