// The legend box's look, screen == export, pinned as a SHARED wire fixture (`tests/fixtures/wire/legend_look.json`). Each case states
// the look the user set (`PlotView.legendLook`), what the SCREEN draws (the real `PlotLegend`: its rows in order, its columns, its inline
// style), the request the Stage's export sends (`text_fonts.legend`, the real request builder), and `drawn`: the one description
// of the picture both sides must produce (`tests/test_export_legend_look.py` reads the matplotlib legend against it). Regenerate only
// after a DELIBERATE rule change:  LEGEND_LOOK_FIXTURE_WRITE=1 npx vitest run src/lib/legendLookFixture.test.tsx

import { cleanup, render } from "@testing-library/react";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { loadMarks } from "./marksLoader";

import PlotLegend from "../components/Stage/PlotLegend";
import type { FigureSpec } from "./api/figures";
import type { StoreGet } from "./exportActive";
import { createFigureDocument } from "./figureDocument";
import { buildStageFigureSpec } from "./figureSpecStage";
import type { LegendLook } from "./legendLookRead";
import type { AxisLabelStyle } from "./types";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "legend_look.json");

const DS: Dataset = {
  id: "d1", name: "look.csv",
  data: { time: [0, 1, 2, 3], values: [[1, 5, 9], [2, 6, 8], [3, 5, 9], [4, 7, 8]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} },
};

/** The picture, in the units both sides share: frame width in px (the export reads it x 0.75 as points), ems for swatch and gap. */
interface Drawn {
  rows: string[];
  columns: number[] | null;
  frame: { px: number; color: string | null } | null;
  bg: { hex: string; alpha: number } | null;
  textColor: string | null;
  swatchEm: number | null;
  gapEm: number | null;
  /** The title: its text and whether it is bold (only with a bold legend font), always left-aligned. */
  title: { text: string; bold: boolean } | null;
}
interface Case { name: string; look: LegendLook | undefined; title?: string; font?: AxisLabelStyle; drawn: Drawn }

const NONE: Omit<Drawn, "rows"> = { columns: null, frame: null, bg: null, textColor: null, swatchEm: null, gapEm: null, title: null };

const CASES: Case[] = [
  { name: "no look: the legend as it always was", look: undefined, drawn: { ...NONE, rows: ["A", "B", "C"] } },
  {
    name: "frame colour and width, background colour and opacity, text colour",
    look: { frameColor: "#cc0000", frameWidth: 2, bg: "#ffffee", bgOpacity: 0.5, color: "#223344" },
    drawn: { ...NONE, rows: ["A", "B", "C"], frame: { px: 2, color: "#cc0000" }, bg: { hex: "#ffffee", alpha: 0.5 }, textColor: "#223344" },
  },
  {
    name: "a background alone, and a frame width of 0 (no line)",
    look: { bg: "#ffff00", frameWidth: 0 },
    drawn: { ...NONE, rows: ["A", "B", "C"], frame: { px: 0, color: null }, bg: { hex: "#ffff00", alpha: 1 }, textColor: "#000000" }, // a light background: the text turns black on both sides
  },
  {
    name: "two columns, a longer swatch, a wider gap",
    look: { columns: 2, swatch: 3, gap: 1 },
    drawn: { ...NONE, rows: ["A", "B", "C"], columns: [2, 1], swatchEm: 3, gapEm: 1 },
  },
  { name: "one row", look: { oneRow: true }, drawn: { ...NONE, rows: ["A", "B", "C"], columns: [1, 1, 1] } },
  { name: "a title in a plain font: left, in the rows' weight", look: undefined, title: "Samples", drawn: { ...NONE, rows: ["A", "B", "C"], title: { text: "Samples", bold: false } } },
  { name: "a title in a bold legend font: bold", look: undefined, title: "Samples", font: { bold: true }, drawn: { ...NONE, rows: ["A", "B", "C"], title: { text: "Samples", bold: true } } },
  { name: "a row left out: its curve stays", look: { hide: [0] }, drawn: { ...NONE, rows: ["B", "C"] } },
  { name: "the legend's own order, and a row left out", look: { order: [2, 0, 1], hide: [1] }, drawn: { ...NONE, rows: ["C", "A"] } },
];

const viewOf = (c: Case): PlotView => ({ ...defaultPlotView(), yKeys: [0, 1, 2], legendLook: c.look, ...(c.title ? { legendTitle: c.title } : {}), ...(c.font ? { legendFont: c.font } : {}) });

function request(c: Case): FigureSpec {
  const view = viewOf(c);
  const document = createFigureDocument({ id: "w1-doc", name: "Look", datasetId: "d1", view });
  const get = (() => ({
    ...view, focusedWindowId: "w1", windowsForSave: () => [{ id: "w1", kind: "plot", document }], autoSeriesStyles: false, defaultTrace: "Line",
  })) as unknown as StoreGet;
  return buildStageFigureSpec(get, DS, "look", { fmt: "svg", style: "default", dpi: 100, title: "A title", xLabel: "", yLabel: "" });
}

/** What the request asks for, as `drawn` (the frame width is points on the wire: points / 0.75 = px). */
function wire(spec: FigureSpec, order: string[]): Drawn {
  const l = (spec.text_fonts?.legend ?? {}) as Record<string, unknown>;
  const rows = ((l.rows as number[] | undefined) ?? order.map((_, i) => i)).filter((i) => !((l.hide as number[] | undefined) ?? []).includes(i)).map((i) => order[i]!);
  const edge = l.frame_color as string | undefined;
  const width = l.frame_width as number | undefined;
  return {
    rows,
    columns: l.one_row ? order.map(() => 1) : l.columns ? colSizes(rows.length, l.columns as number) : null,
    frame: width !== undefined || edge ? { px: width === undefined ? 1 : Math.round((width / 0.75) * 1000) / 1000, color: edge ?? null } : null,
    bg: l.bg ? { hex: l.bg as string, alpha: (l.bg_alpha as number | undefined) ?? 1 } : null,
    textColor: (l.color as string | undefined) ?? null,
    swatchEm: (l.swatch_len as number | undefined) ?? null,
    gapEm: (l.row_gap as number | undefined) ?? null,
    title: spec.overrides?.legend?.title ? { text: spec.overrides.legend.title, bold: l.bold === true } : null,
  };
}
const colSizes = (n: number, c: number): number[] => Array.from({ length: Math.min(c, n) }, (_, k) => Math.floor(n / Math.min(c, n)) + (k < n % Math.min(c, n) ? 1 : 0));

function screen(c: Case): Drawn {
  useApp.setState({ ...viewOf(c), legendPos: "ne", legendXY: null, legendFrameXY: null, legendSize: null, plotTool: "pointer", hiddenChannels: [], seriesLabels: {} } as never);
  const { container } = render(<PlotLegend series={[{ label: "A", unit: "" }, { label: "B", unit: "" }, { label: "C", unit: "" }]} plotted={[0, 1, 2]} hidden={[false, false, false]} />);
  const box = container.querySelector(".qzk-legend") as HTMLElement;
  const cols = [...box.querySelectorAll(".qzk-legend-col")].map((col) => col.querySelectorAll(".it").length);
  const st = box.style;
  const rgba = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(st.background); // a fully opaque colour is serialised as rgb()
  return {
    rows: [...box.querySelectorAll(".qzk-legend-label")].map((e) => e.textContent ?? ""),
    columns: cols.length ? cols : null,
    frame: st.borderWidth ? { px: st.borderStyle === "none" ? 0 : parseFloat(st.borderWidth), color: st.borderColor ? rgbHex(st.borderColor) : null } : null,
    bg: rgba ? { hex: `#${[1, 2, 3].map((i) => Number(rgba[i]).toString(16).padStart(2, "0")).join("")}`, alpha: rgba[4] === undefined ? 1 : Number(rgba[4]) } : null,
    textColor: st.getPropertyValue("--lg-color") || null,
    swatchEm: st.getPropertyValue("--lg-sw") ? parseFloat(st.getPropertyValue("--lg-sw")) : null,
    gapEm: st.getPropertyValue("--lg-gap") ? parseFloat(st.getPropertyValue("--lg-gap")) : null,
    // CSS gives the title no weight of its own (the next test reads the stylesheet): it is bold exactly when the box says so
    title: box.querySelector(".qzk-legend-title") ? { text: box.querySelector(".qzk-legend-title")!.textContent ?? "", bold: box.classList.contains("fb") } : null,
  };
}
function rgbHex(css: string): string {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(css);
  return m ? `#${[1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, "0")).join("")}` : css;
}

beforeAll(async () => { await loadMarks(); }); // the look rides the marks chunk, which a view with a look loads
afterEach(cleanup);

describe("legend look, screen == export", () => {
  it.each(CASES)("screen: $name", (c) => {
    expect(screen(c)).toEqual(c.drawn);
  });

  it.each(CASES)("request: $name", (c) => {
    expect(wire(request(c), ["A", "B", "C"])).toEqual(c.drawn);
  });

  it("the stylesheet gives the legend title no weight of its own, and the panel legend none inline", () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "styles", "shell.css"), "utf8");
    const rule = css.split("\n").find((l) => l.includes(".qzk-legend-title") && l.includes("{")) ?? "";
    expect(rule).not.toMatch(/font-weight/);
    const panel = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "components", "Stage", "SpatialPanelLegend.tsx"), "utf8");
    expect(panel).not.toMatch(/fontWeight/);
  });

  it("a view with no look sends no look keys and no text_fonts at all", () => {
    expect(request(CASES[0]!).text_fonts).toBeUndefined();
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = { cases: CASES.map((c) => ({ name: c.name, request: request(c), drawn: c.drawn })) };
    if (process.env.LEGEND_LOOK_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
