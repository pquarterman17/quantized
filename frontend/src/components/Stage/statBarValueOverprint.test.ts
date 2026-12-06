// A written value never overprints the error bar of its own bar: beyond the end it starts over the whisker (and the "n=" caption), inside it ends
// under the whisker's lower end. The axis takes the head room a turned value needs (`barDomain`), so this holds with values at the top of the plot.
import { describe, expect, it } from "vitest";

import { resolveStatMarks } from "../../lib/statMarks";
import { placeLabels } from "../../lib/statBarValueLift";
import { labelBarsOf } from "./statBarValueBars";
import { barValueSpecs } from "./statBarValuePaint";
import { barDomain, drawMarks } from "./statDrawMarks";
import type { StatDrawData } from "./statRender";

type Bar = Extract<StatDrawData, { mode: "bar" }>;
const cell = (mean: number, sem: number) => ({ mean, n: 5, sem, err: sem });
const means = [1210, 2466, 1842, 3025, 960, 2729, 1508, 2229, 1750, 2880];
const draw = (showN: boolean): Bar =>
  ({
    mode: "bar", stacked: false, valueLabel: "v", groupLabel: "g", showN,
    data: { seriesLabels: ["S", "T"], groups: means.map((m, i) => ({ label: `g${i}`, series: [cell(m, 40), cell(m * 0.4, 20)] })) },
    marks: resolveStatMarks("bar", { seriesLooks: { S: { barValue: "outside", barValueSize: 12 }, T: { barValue: "outside", barValueSize: 12 } } } as never),
  }) as unknown as Bar;

describe("a written value and the error bar of its bar", () => {
  for (const showN of [true, false]) {
    it(`never meet, on the axis the chart draws (n caption ${showN ? "on" : "off"})`, () => {
      const d = draw(showN);
      const m = drawMarks(d);
      const [lo, hi] = barDomain(d, m);
      const rect = { x: 50, y: 20, w: 700, h: 330 };
      const vy = (v: number) => rect.y + rect.h - ((v - lo) / (hi - lo)) * rect.h;
      const slots = means.map((_, i) => ({ cx: (i + 0.5) / means.length }));
      const { bars } = labelBarsOf(rect, d, m, barValueSpecs(d, m), slots, vy, vy(0));
      const placed = placeLabels(bars);
      expect(placed.filter(Boolean)).toHaveLength(bars.length); // every value is written: the axis made room for the turned ones
      placed.forEach((p, i) => {
        const b = bars[i]!;
        if (p!.side === 1) expect(p!.at, `bar ${i}`).toBeGreaterThanOrEqual(b.out); // starts over the whisker (and caption)
        else expect(p!.at, `bar ${i}`).toBeLessThanOrEqual(b.inner); // ends under the whisker's lower end
      });
    });
  }
});
