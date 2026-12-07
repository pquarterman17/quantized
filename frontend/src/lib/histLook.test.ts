// A histogram series has the look of a bar on the canvas legend and on the export request (tests/fixtures/wire/hist_look.json,
// asserted by tests/test_hist_look.py for the matplotlib bars): its swatch is a box in that look, and the look keys ride the wire for
// it although its style carries no `bars`.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import fixture from "../../../tests/fixtures/wire/hist_look.json";
import { lookWire } from "./barLookWire";
import { barSwatch } from "./barSwatch";
import { buildExportStyles } from "./exportStyles";
import type { SeriesStyle } from "./seriesStyleTypes";

const HIST = { begin: 0, end: 4, width: 1, closed: "left", lastBin: "full" } as const;
const KEYS: Record<string, keyof SeriesStyle> = {
  fill_color: "fillColor", fill_alpha: "fillAlpha", fill_pattern: "fillPattern", pattern_color: "patternColor",
  pattern_width: "patternWidth", pattern_gap: "patternGap", edge_color: "edgeColor", edge_width: "edgeWidth",
};
interface Case { name: string; wire: Record<string, string | number>; swatch: { fill: string; fillOpacity: string; stroke: string | null; pattern: boolean; patternStroke?: string } }
const styleOf = (wire: Record<string, string | number>): SeriesStyle => ({
  hist: HIST,
  ...Object.fromEntries(Object.entries(wire).map(([k, v]) => [KEYS[k], v])),
}) as SeriesStyle;

describe.each(fixture.cases as unknown as Case[])("histogram look: $name", (c) => {
  const style = styleOf(c.wire);
  it("is the fixture's wire, with no `bars` on the style", () => {
    expect(lookWire(style, 0)).toEqual(c.wire);
    expect(style.bars).toBeUndefined();
    const [spec] = buildExportStyles([0], { 0: style });
    for (const [k, v] of Object.entries(c.wire)) expect((spec as unknown as Record<string, unknown>)[k]).toBe(v);
    expect((spec as unknown as { hist?: unknown }).hist).toEqual(HIST);
  });
  it("has a box swatch in that look (never the line)", () => {
    const node = barSwatch(style, fixture.colour);
    expect(node).not.toBeNull();
    const html = renderToStaticMarkup(node!);
    expect(html).toContain('data-bar="true"');
    expect(html).toContain(`fill="${c.swatch.fill}"`);
    expect(html).toContain(`fill-opacity="${c.swatch.fillOpacity}"`);
    if (c.swatch.stroke) expect(html).toContain(`stroke="${c.swatch.stroke}"`);
    else expect(html).not.toContain('fill="none" stroke=');
    expect(html.includes("<pattern")).toBe(c.swatch.pattern);
    if (c.swatch.patternStroke) expect(html).toContain(`stroke="${c.swatch.patternStroke}"`);
  });
});

it("a curve that is no histogram, bar or fill keeps its line swatch", () => {
  expect(barSwatch({}, "#336699")).toBeNull();
  expect(barSwatch({ fillColor: "#ffd27f" }, "#336699")).toBeNull();
});
