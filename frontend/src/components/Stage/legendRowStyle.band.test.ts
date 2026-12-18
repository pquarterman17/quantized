// A fit band's legend swatches: confidence = light filled box with a solid edge, prediction = dotted outline over a
// fainter fill (the export's legend draws the same, calc.figure_bar_look.area_swatch).

import { describe, expect, it } from "vitest";

import type { PlotSeriesSpec } from "../../lib/plotdata";
import { barSwatch } from "../../lib/barSwatch";
import { legendRowStyle } from "./legendRowStyle";

const row = (band: number) => legendRowStyle({ label: "b", band } as PlotSeriesSpec, 1, undefined, undefined, true, undefined).sample!;

describe("fit band legend swatches", () => {
  it("are told apart: filled solid-edged box vs dotted outline", () => {
    expect(row(1)).toMatchObject({ fill: "under", fillAlpha: 0.2 });
    expect(row(1).line).toBeUndefined();
    expect(row(3)).toMatchObject({ fill: "under", fillAlpha: 0.1, line: "dotted" });
  });

  it("draw as a box swatch with the prediction edge dotted", () => {
    const html = (band: number) => JSON.stringify((barSwatch(row(band), "red")!.props as { style: unknown }).style);
    expect(html(1)).not.toContain("dotted");
    expect(html(3)).toContain("dotted");
  });
});
