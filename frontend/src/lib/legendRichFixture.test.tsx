// Spans inside a legend row's text, screen == export, pinned as a SHARED wire fixture (`tests/fixtures/wire/legend_rich.json`). Each case
// states the look and row names the user set, what the SCREEN draws (the real `PlotLegend`: each row's runs, read from the DOM), the
// request the Stage's export sends (`text_fonts.legend.row_rich`, the real request builder) and `drawn`: the one description both sides
// must produce (`tests/test_export_legend_rich.py` reads the matplotlib legend against it). Regenerate only after a DELIBERATE rule
// change:  LEGEND_RICH_FIXTURE_WRITE=1 npx vitest run src/lib/legendRichFixture.test.tsx

import { cleanup, render } from "@testing-library/react";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import PlotLegend from "../components/Stage/PlotLegend";
import { useApp } from "../store/useApp";
import type { FigureSpec } from "./api/figures";
import type { StoreGet } from "./exportActive";
import { createFigureDocument } from "./figureDocument";
import { buildStageFigureSpec } from "./figureSpecStage";
import type { LegendLook } from "./legendLookRead";
import { loadMarks } from "./marksLoader";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "legend_rich.json");

const DS: Dataset = {
  id: "d1", name: "look.csv",
  data: { time: [0, 1, 2, 3], values: [[1, 5, 9], [2, 6, 8], [3, 5, 9], [4, 7, 8]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} },
};

/** One run as both sides describe it: the text and the look it carries (null = the row's own). */
interface RunDrawn { text: string; color: string | null; pt: number | null; family: string | null; u: boolean }
/** Per row: its text, and its runs (null = the row is plain text). */
interface Row { text: string; runs: RunDrawn[] | null }
interface Case { name: string; look: LegendLook | undefined; labels: Record<number, string>; drawn: Row[] }

const run = (text: string, p: Partial<RunDrawn> = {}): RunDrawn => ({ text, color: null, pt: null, family: null, u: false, ...p });

const CASES: Case[] = [
  { name: "no spans: the legend as it always was", look: undefined, labels: {}, drawn: [{ text: "A", runs: null }, { text: "B", runs: null }, { text: "C", runs: null }] },
  {
    name: "a colour run and an underlined run in one row, the others plain",
    look: { rich: { 0: "<color=#cc0000>Fe</color> <u>film</u>" } }, labels: { 0: "Fe film" },
    drawn: [{ text: "Fe film", runs: [run("Fe", { color: "#cc0000" }), run(" "), run("film", { u: true })] }, { text: "B", runs: null }, { text: "C", runs: null }],
  },
  {
    name: "a larger run, a run in another font, and a row that is not the first",
    look: { rich: { 1: "x <size=20>big</size> <font=DejaVu Serif>serif</font>" } }, labels: { 1: "x big serif" },
    drawn: [{ text: "A", runs: null }, { text: "x big serif", runs: [run("x "), run("big", { pt: 20 }), run(" "), run("serif", { family: "DejaVu Serif" })] }, { text: "C", runs: null }],
  },
  {
    name: "a source of a text the row no longer has is ignored (a renamed row)",
    look: { rich: { 0: "<u>old</u>" } }, labels: { 0: "renamed" },
    drawn: [{ text: "renamed", runs: null }, { text: "B", runs: null }, { text: "C", runs: null }],
  },
];

const viewOf = (c: Case): PlotView => ({ ...defaultPlotView(), yKeys: [0, 1, 2], legendLook: c.look, seriesLabels: c.labels });

function request(c: Case): FigureSpec {
  const view = viewOf(c);
  const document = createFigureDocument({ id: "w1-doc", name: "Rich", datasetId: "d1", view });
  const get = (() => ({
    ...view, focusedWindowId: "w1", windowsForSave: () => [{ id: "w1", kind: "plot", document }], autoSeriesStyles: false, defaultTrace: "Line",
  })) as unknown as StoreGet;
  return buildStageFigureSpec(get, DS, "rich", { fmt: "svg", style: "default", dpi: 100, title: "A title", xLabel: "", yLabel: "" });
}

const rgbHex = (css: string): string | null => {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(css);
  return m ? `#${[1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, "0")).join("")}` : css || null;
};

/** What the canvas shows: each label's child spans as runs (a label with none is plain). */
function screen(c: Case): Row[] {
  useApp.setState({ ...viewOf(c), legendPos: "ne", legendXY: null, legendFrameXY: null, legendSize: null, plotTool: "pointer", hiddenChannels: [] } as never);
  const { container } = render(<PlotLegend series={[{ label: "A", unit: "" }, { label: "B", unit: "" }, { label: "C", unit: "" }]} plotted={[0, 1, 2]} hidden={[false, false, false]} />);
  return [...container.querySelectorAll(".qzk-legend-label")].map((label) => {
    const spans = [...label.children] as HTMLElement[];
    return {
      text: label.textContent ?? "",
      runs: spans.length ? spans.map((s) => run(s.textContent ?? "", {
        color: rgbHex(s.style.color), pt: s.style.fontSize ? Math.round((parseFloat(s.style.fontSize) * 3) / 4 * 100) / 100 : null,
        family: s.style.fontFamily ? s.style.fontFamily.split(",")[0]!.replace(/["']/g, "").trim() : null, u: s.style.textDecoration === "underline",
      })) : null,
    };
  });
}

/** What the request asks for: each row's text (its own name or the series') and the source riding with its position. */
function wire(spec: FigureSpec, c: Case): { rows: string[]; row_rich: Record<string, string> | undefined } {
  const l = (spec.text_fonts?.legend ?? {}) as { row_rich?: Record<string, string> };
  const rows = [0, 1, 2].map((i) => spec.series_styles?.[i]?.legend ?? DS.data.labels[i]!);
  expect(rows).toEqual(CASES.find((k) => k === c)!.drawn.map((r) => r.text));
  return { rows, row_rich: l.row_rich };
}

beforeAll(async () => { await loadMarks(); }); // the spans ride the marks chunk, which a view with a look loads
afterEach(cleanup);

describe("legend row spans, screen == export", () => {
  it.each(CASES)("screen: $name", (c) => {
    expect(screen(c)).toEqual(c.drawn);
  });

  it.each(CASES)("request: $name", (c) => {
    const w = wire(request(c), c);
    const want = c.look?.rich;
    expect(w.row_rich).toEqual(want);
  });

  it("a view with no spans sends no row_rich", () => {
    expect(request(CASES[0]!).text_fonts?.legend?.row_rich).toBeUndefined();
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = { cases: CASES.map((c) => ({ name: c.name, request: request(c), drawn: c.drawn })) };
    if (process.env.LEGEND_RICH_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
