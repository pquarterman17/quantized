// The legend's and the plot title's font, screen == export, pinned as a SHARED wire fixture
// (`tests/fixtures/wire/text_fonts.json`). Each case states the font the user set (`PlotView.legendFont` / `titleFont`,
// CSS px), what the SCREEN draws (the legend element's real size variable and classes from `PlotLegend`; the title's CSS from the
// same `textFontCss` the uPlot plugin applies), the request the Stage's export sends (`text_fonts`, size in POINTS =
// px x 0.75), and `drawn`: what matplotlib must draw (`tests/test_export_text_fonts.py`). Regenerate only after a
// DELIBERATE rule change:  TEXT_FONTS_FIXTURE_WRITE=1 npx vitest run src/lib/textFontsFixture.test.tsx

import { render } from "@testing-library/react";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import PlotLegend from "../components/Stage/PlotLegend";
import type { FigureSpec } from "./api/figures";
import type { StoreGet } from "./exportActive";
import { createFigureDocument } from "./figureDocument";
import { buildStageFigureSpec } from "./figureSpecStage";
import { defaultPlotView, type PlotView } from "./plotview";
import { textFontCss } from "./textFontCss";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "text_fonts.json");

const DS: Dataset = {
  id: "d1", name: "fonts.csv",
  data: { time: [0, 1, 2, 3], values: [[1, 50], [2, 60], [3, 55], [4, 70]], labels: ["M", "T"], units: ["emu", "K"], metadata: {} },
};

/** What matplotlib must draw: size in points (null = the preset's), bold, italic. */
interface Drawn { size: number | null; bold: boolean; italic: boolean }
interface Case {
  name: string;
  view: Partial<PlotView>;
  /** Extra request fields (a secondary axis rebuilds the legend). */
  extra?: Partial<FigureSpec>;
  drawn: { legend: Drawn; title: Drawn };
}
const PLAIN: Drawn = { size: null, bold: false, italic: false };

const CASES: Case[] = [
  { name: "no font set", view: { yKeys: [0, 1] }, drawn: { legend: PLAIN, title: PLAIN } },
  {
    name: "a 16 px bold legend and a 24 px italic title",
    view: { yKeys: [0, 1], legendFont: { size: 16, bold: true }, titleFont: { size: 24, italic: true } },
    drawn: { legend: { size: 12, bold: true, italic: false }, title: { size: 18, bold: false, italic: true } },
  },
  {
    name: "only the legend, italic, no size",
    view: { yKeys: [0, 1], legendFont: { italic: true } },
    drawn: { legend: { size: null, bold: false, italic: true }, title: PLAIN },
  },
  {
    name: "a secondary axis rebuilds the legend: the font still applies",
    view: { yKeys: [0, 1], y2Keys: [1], legendFont: { size: 20, bold: true, italic: true }, titleFont: { size: 16 } },
    drawn: { legend: { size: 15, bold: true, italic: true }, title: { size: 12, bold: false, italic: false } },
  },
];

const viewOf = (c: Case): PlotView => ({ ...defaultPlotView(), ...c.view });

/** The request the focused Stage window's Export figure sends (the real builder). */
function request(c: Case): FigureSpec {
  const view = viewOf(c);
  const document = createFigureDocument({ id: "w1-doc", name: "Fonts", datasetId: "d1", view });
  const get = (() => ({
    ...view, focusedWindowId: "w1", windowsForSave: () => [{ id: "w1", kind: "plot", document }], autoSeriesStyles: false, defaultTrace: "Line",
  })) as unknown as StoreGet;
  return buildStageFigureSpec(get, DS, "fonts", { fmt: "svg", style: "default", dpi: 100, title: "A title", xLabel: "", yLabel: "" });
}

/** What the request asks for, as `drawn`. */
function wire(spec: FigureSpec): Case["drawn"] {
  const one = (part: "legend" | "title"): Drawn => {
    const f = spec.text_fonts?.[part];
    return { size: f?.size ?? null, bold: f?.bold === true, italic: f?.italic === true };
  };
  return { legend: one("legend"), title: one("title") };
}

/** What the screen's inline style says, as `drawn` (CSS px -> points, the one conversion). */
function screen(css: ReturnType<typeof textFontCss>): Drawn {
  return { size: css.fontSize ? (parseFloat(css.fontSize) * 3) / 4 : null, bold: css.fontWeight === "700", italic: css.fontStyle === "italic" };
}

function legendOnScreen(c: Case): HTMLElement {
  useApp.setState({ ...viewOf(c), legendPos: "ne", legendXY: null, legendFrameXY: null, legendSize: null, plotTool: "pointer" } as never);
  const { container } = render(<PlotLegend series={[{ label: "M", unit: "emu" }, { label: "T", unit: "K" }]} plotted={[0, 1]} hidden={[false, false]} />);
  return container.querySelector(".qzk-legend") as HTMLElement;
}

describe("legend and plot-title fonts, screen == export", () => {
  it.each(CASES)("screen: $name", (c) => {
    const el = legendOnScreen(c);
    // The legend's CSS: --lg-fs is the size, fb / fi the bold and italic (shell.css).
    expect(screen({
      fontSize: el.style.getPropertyValue("--lg-fs") || undefined,
      fontWeight: el.classList.contains("fb") ? "700" : undefined,
      fontStyle: el.classList.contains("fi") ? "italic" : undefined,
    })).toEqual(c.drawn.legend);
    expect(screen(textFontCss(viewOf(c).titleFont))).toEqual(c.drawn.title); // the string the title plugin applies to .u-title
  });

  it.each(CASES)("request: $name", (c) => {
    expect(wire(request(c))).toEqual(c.drawn);
  });

  it("a view with no font sends no text_fonts at all", () => {
    expect(request(CASES[0]).text_fonts).toBeUndefined();
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = { cases: CASES.map((c) => ({ name: c.name, request: request(c), drawn: c.drawn })) };
    if (process.env.TEXT_FONTS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
