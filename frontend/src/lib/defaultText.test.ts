// Item 52: the default axis text. One size source, fitted to the plot's width; the Screen template only.
import { describe, expect, it, vi } from "vitest";

import { LEGACY_TEXT, textSizes } from "./niceTicks";
import { fitTickPx, PLOT_TEMPLATES, SCREEN_TICK_PX } from "./plotTemplates";
import type { PlotPayload } from "./plotdata";
import { buildOpts } from "./uplotOpts";

const payload: PlotPayload = { data: [[0, 1, 2], [10, 20, 30]], series: [{ label: "M", unit: "emu" }], xLabel: "Field", xUnit: "Oe" };
const base = { height: 400, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: vi.fn() };
const px = (font: unknown): number => Number(/(\d+(?:\.\d+)?)px/.exec(String(font))?.[1]);

describe("fitTickPx", () => {
  it("is the template's size from 900 px up, proportional below, never under 12 px", () => {
    expect(fitTickPx(16, 1400)).toBe(16);
    expect(fitTickPx(16, 900)).toBe(16);
    expect(fitTickPx(16, 800)).toBe(14); // 16 x 800/900 = 14.2
    expect(fitTickPx(16, 600)).toBe(12);
    expect(fitTickPx(16, 400)).toBe(12);
  });
  it("keeps a size the user chose under 12 px, and scales a larger one", () => {
    expect(fitTickPx(9, 300)).toBe(9);
    expect(fitTickPx(20, 450)).toBe(12);
    expect(fitTickPx(20, 900)).toBe(20);
  });
});

describe("textSizes", () => {
  it("is 16 / 19 / 15 / 13 px on a plot 900 px wide and 12 / 15 / 11 / 10 px on a small one", () => {
    expect(textSizes(950)).toEqual({ tick: 16, title: 19, legend: 15, note: 13 });
    expect(textSizes(400)).toEqual({ tick: 12, title: 15, legend: 11, note: 10 });
  });
  it("never goes under the sizes the stages drew before", () => {
    for (const w of [200, 400, 600, 950]) {
      const t = textSizes(w);
      expect(t.tick).toBeGreaterThanOrEqual(LEGACY_TEXT.tick);
      expect(t.title).toBeGreaterThanOrEqual(LEGACY_TEXT.title);
      expect(t.legend).toBeGreaterThanOrEqual(LEGACY_TEXT.legend);
      expect(t.note).toBeGreaterThanOrEqual(LEGACY_TEXT.note);
    }
  });
  it("follows the Font size preference, on every plot kind", () => {
    const keep = PLOT_TEMPLATES[0].fontSize;
    PLOT_TEMPLATES[0].fontSize = 20;
    expect(textSizes(950).tick).toBe(20);
    PLOT_TEMPLATES[0].fontSize = keep;
  });
});

describe("the X-Y plot's axis text", () => {
  const opts = (width: number, fontSize: number | undefined) => buildOpts(payload, { ...base, width, ...(fontSize === undefined ? {} : { fontSize }) });
  it("the Screen template draws 16 px ticks and 19 px titles on 950 px, 12 and 15 on 400 px", () => {
    const wide = opts(950, SCREEN_TICK_PX).axes!;
    expect(px(wide[0].font)).toBe(16);
    expect(px(wide[0].labelFont)).toBe(19);
    const narrow = opts(400, SCREEN_TICK_PX).axes!;
    expect(px(narrow[0].font)).toBe(12);
    expect(px(narrow[0].labelFont)).toBe(15);
  });
  it("another template keeps its own size and its +2 px title, whatever the width", () => {
    for (const w of [400, 950]) {
      const a = opts(w, 14).axes!; // the Presentation template's size
      expect(px(a[0].font)).toBe(14);
      expect(px(a[0].labelFont)).toBe(16);
    }
  });
  it("a bare opts (no template) keeps the old 12 px", () => {
    expect(px(opts(950, undefined).axes![0].font)).toBe(12);
  });
  it("the bands grow with the text, the gap to the title stays small", () => {
    const a = opts(950, SCREEN_TICK_PX).axes!;
    expect(a[0].size).toBe(38); // 16 px ticks + 22
    expect(a[0].labelSize).toBeLessThan(35);
  });
});
