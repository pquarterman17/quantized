// The look of a Stat Stage bar series (wave 50): the saved shape, the painter, the double-click hit-test and the export wire. The
// popup is exercised through the real stage in `StatBarDialog.test.tsx`; the export half is `tests/test_calc_figure_bar_look.py`.

import { describe, expect, it } from "vitest";

import { resolveStatMarks } from "../../lib/statMarks";
import { normalizeSeriesLooks, seriesLooksWire } from "../../lib/statSeriesLooks";
import { sanitizeStatMarks } from "../../lib/plotviewSanitize";
import { paintStatBar } from "./statBarPaint";
import { barSeriesAt } from "./statBarHit";
import { drawLegendKey } from "./statLegendFont";
import { drawBar } from "./statRenderBar";
import { plotRect, type StatDrawData } from "./statRender";

const barDraw = (series: string[], looks?: unknown): Extract<StatDrawData, { mode: "bar" }> => ({
  mode: "bar", valueLabel: "v", groupLabel: "g", stacked: false,
  data: { seriesLabels: series, groups: ["g1", "g2"].map((label) => ({ label, series: series.map((_s, k) => ({ mean: 2 + k, sem: 0.1, n: 4 })) })) },
  marks: resolveStatMarks("bar", { seriesLooks: looks } as never),
});

function recorder(): { ctx: CanvasRenderingContext2D; log: string[]; styles: unknown[] } {
  const log: string[] = [];
  const styles: unknown[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 40 }) : k === "createPattern" ? () => ({ setTransform: () => undefined }) : (...a: unknown[]) => void log.push(`${k}:${a.join(",")}`)),
    set: (t, k: string, v) => { t[k] = v; if (k === "fillStyle") styles.push(v); return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, log, styles };
}

describe("the saved shape: keyed by series NAME, validated where read", () => {
  it("the sanitizer holds the object and the reader keeps only what validates", () => {
    const saved = sanitizeStatMarks({ seriesLooks: { Y: { fillColor: "#ffffff", fillPattern: "cross", edgeWidth: 99, fillAlpha: "x", barWidth: 0.3, color: "red" }, "": 5 } });
    expect(saved.seriesLooks).toBeDefined();
    expect(normalizeSeriesLooks(saved.seriesLooks)).toEqual({ Y: { fillColor: "#ffffff", fillPattern: "cross" } });
    expect(normalizeSeriesLooks([1, 2])).toBeUndefined();
    expect(normalizeSeriesLooks({ Y: {} })).toBeUndefined();
  });

  it("a series keeps its look when the columns are reordered; the export aligns it to the request's series", () => {
    const looks = normalizeSeriesLooks({ B: { fillColor: "#00aa44", color: "#112233" } });
    expect(seriesLooksWire(looks, ["A", "B"])).toEqual([null, { fill_color: "#00aa44", color: "#112233" }]);
    expect(seriesLooksWire(looks, ["B", "A"])).toEqual([{ fill_color: "#00aa44", color: "#112233" }, null]);
    expect(seriesLooksWire(looks, ["C"])).toBeUndefined();
    expect(seriesLooksWire(undefined, ["A"])).toBeUndefined();
  });
});

describe("the painter", () => {
  it("a bar with no look is the bar it always was: a 0.75 fill and a 1 px stroke in the series colour", () => {
    const { ctx, log } = recorder();
    paintStatBar(ctx, "#336699", undefined, 10, 20, 30, 40);
    expect(log).toEqual(["fillRect:10,20,30,40", "strokeRect:10,20,30,40"]);
  });

  it("a white fill with a black border draws white and strokes black; none draws neither", () => {
    const a = recorder();
    paintStatBar(a.ctx, "#336699", { fillColor: "#FFFFFF", fillAlpha: 1, edgeColor: "#000000", edgeWidth: 2 }, 0, 0, 5, 5);
    expect(String(a.styles[0])).toContain("#FFFFFF");
    expect((a.ctx as unknown as { strokeStyle: string }).strokeStyle).toBe("#000000");
    expect((a.ctx as unknown as { lineWidth: number }).lineWidth).toBe(2);
    const b = recorder();
    paintStatBar(b.ctx, "#336699", { fillColor: "none", edgeColor: "none" }, 0, 0, 5, 5);
    expect(b.log.some((l) => l.startsWith("strokeRect"))).toBe(false);
  });

  it("a pattern fills with a repeating tile", () => {
    const { ctx, styles } = recorder();
    paintStatBar(ctx, "#336699", { fillPattern: "forward", patternColor: "#7F469B" }, 0, 0, 5, 5);
    expect(typeof styles[0]).toBe("object"); // the CanvasPattern, not a colour string
  });

  it("drawBar reads each series' look by its name: series B patterned, series A plain", () => {
    const { ctx, styles } = recorder();
    drawBar(ctx, { x: 0, y: 0, w: 400, h: 300 }, barDraw(["A", "B"], { B: { fillColor: "#ffffff", fillPattern: "cross" } }), "#000", "#666");
    expect(styles.filter((s) => typeof s === "object").length).toBe(2); // B's two bars (one per category)
  });
});

describe("the legend key", () => {
  it("shows the series' fill and border, not its identity colour: a white series with a black border is white with a black border", () => {
    const { ctx, log, styles } = recorder();
    drawLegendKey(ctx, { x: 0, y: 0, w: 400, h: 300 }, [{ label: "C", color: "#000000", look: { fillColor: "#FFFFFF", fillAlpha: 1, edgeColor: "#000000", edgeWidth: 1 } }, { label: "M", color: "#336699" }], "#000");
    expect(String(styles[0])).toContain("#FFFFFF"); // C's swatch is filled white
    expect(log.some((l) => l.startsWith("strokeRect"))).toBe(true); // ... and edged
    expect(styles.includes("#336699")).toBe(true); // M, with no look, is the plain swatch
  });
});

describe("the double-click: which series' bar", () => {
  it("finds the grouped bar under the point and nothing between bars", () => {
    const d = barDraw(["A", "B"]);
    const rect = plotRect(400, 300, d);
    // the bar of series B in the first category: bottom of the plot is zero, so a point just above the baseline is inside every bar
    const y = rect.y + rect.h - 3;
    const hits = new Set<string | null>();
    for (let x = rect.x; x < rect.x + rect.w / 2; x += 2) hits.add(barSeriesAt(d, 400, 300, x, y));
    expect(hits.has("A") && hits.has("B")).toBe(true);
    expect(barSeriesAt(d, 400, 300, rect.x + 2, rect.y + 2)).toBeNull(); // above every bar
    expect(barSeriesAt(null, 400, 300, 1, 1)).toBeNull();
  });
});
