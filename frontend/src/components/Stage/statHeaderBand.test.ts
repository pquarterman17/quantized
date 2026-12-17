import { describe, expect, it } from "vitest";
import { statAxisSeed } from "../../lib/originStatAxes";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import type { DataStruct } from "../../lib/types";
import { BAND_EM, BAND_FILL, bandCells, bandHeight, bandOf, bandWire, drawHeaderBand, withBandAxes } from "./statHeaderBand";
import { withLiveText } from "./statLiveText";
import { plotRect, type StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";

const COMMENTS = ["6 to 10", "6 to 10", "11-16", "11-16"];
const LETTERS = ["B", "C", "D", "E"];
const data = (comments = COMMENTS): DataStruct => ({ time: [0, 1], values: LETTERS.map(() => [1, 2]), labels: LETTERS, units: LETTERS.map(() => ""),
  metadata: { origin_column_names: LETTERS, column_comments: Object.fromEntries(LETTERS.map((l, i) => [l, comments[i]])) } }) as unknown as DataStruct;
const axes = (chans: number[]) => ({ flat: { slots: chans.map((c) => ({ key: `ch:${c}`, n: 5, label: String(c), group: 0 })) } }) as unknown as LevelAxes;
const box = (n: number) => ({ mode: "box", boxes: Array.from({ length: n }, (_, i) => ({ label: `c${i}` })), valueLabel: "v", groupLabel: "channel" }) as unknown as StatDrawData;
const band = (comments?: string[], chans = [0, 1, 2, 3]) => withLiveText(box(chans.length), data(comments), axes(chans), { headerBand: true }) as StatDrawData & { bandTexts?: string[] };

describe("the header band's cells", () => {
  it("merges equal neighbours and splits half way between the boxes either side", () => {
    expect(bandCells(COMMENTS, [0.125, 0.375, 0.625, 0.875])).toEqual([
      { text: "6 to 10", x0: 0, x1: 0.5 }, { text: "11-16", x0: 0.5, x1: 1 },
    ]);
  });
  it("keeps a repeated text apart when another stands between (two cells, not one)", () => {
    expect(bandCells(["a", "b", "a"], [0.1, 0.5, 0.9]).map((c) => c.text)).toEqual(["a", "b", "a"]);
  });
  it("is 1.53 em of the tick text", () => {
    expect(BAND_EM).toBe(1.53);
    expect(bandHeight(20)).toBe(31);
  });
});

describe("the band read live off the drawn columns", () => {
  it("takes the comment of each axis slot, and follows a reordered column", () => {
    expect(band().bandTexts).toEqual(COMMENTS);
    expect(band(undefined, [3, 2, 1, 0]).bandTexts).toEqual(["11-16", "11-16", "6 to 10", "6 to 10"]);
  });
  it("draws no band when a drawn column has no comment (never a half band)", () => {
    expect(band(["a", "", "b", "b"]).bandTexts).toBeUndefined();
  });
  it("is absent without the page's flag", () => {
    const d = withLiveText(box(4), data(), axes([0, 1, 2, 3]), { groupRow: "comments" }) as { bandTexts?: string[] };
    expect(d.bandTexts).toBeUndefined();
  });
  it("gives the layout room over the frame and the export its wire", () => {
    const d = band();
    expect(bandOf(d)).toHaveLength(2);
    const plain = plotRect(800, 500, box(4));
    const rect = plotRect(800, 500, d);
    expect(rect.band).toBe(bandHeight(rect.t?.tick ?? 10));
    expect(rect.y - plain.y).toBe(rect.band);
    expect(bandWire(d)).toMatchObject({ fill: BAND_FILL, em: BAND_EM });
    expect(plain.band).toBeUndefined();
    expect(withBandAxes({}, box(4))).toEqual({});
    expect(withBandAxes<{ statAxes?: never }>({}, d).statAxes).toMatchObject({ band: { cells: [{ text: "6 to 10" }, { text: "11-16" }] } });
  });
  it("is dropped when the texts do not name the drawn axis", () => {
    expect(bandOf({ ...box(3), bandTexts: ["a", "b"] } as unknown as StatDrawData)).toBeNull();
  });
});

describe("the page's flag reaches the stage", () => {
  it("rides the seed and survives cleaning", () => {
    const seed = statAxisSeed({ stat_header_band: true, curves: [] } as never, "box", undefined);
    expect(seed.dist2Extra?.headerBand).toBe(true);
    expect(cleanDist2Extra({ headerBand: true }).headerBand).toBe(true);
    expect(cleanDist2Extra({ headerBand: "yes" }).headerBand).toBeUndefined();
    expect(statAxisSeed({ curves: [] } as never, "box", undefined).dist2Extra?.headerBand).toBeUndefined();
  });
});

describe("the painter", () => {
  it("fills the band over the frame, draws the divider and the texts, and keeps the text inside its cell", () => {
    const calls: string[] = [];
    const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 6 }) } as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { calls.push(`${k}:${a.join(",")}`); }),
      set: (t, k: string, v) => { t[k] = v; if (k === "fillStyle") calls.push(`fill=${String(v)}`); return true; },
    }) as unknown as CanvasRenderingContext2D;
    const rect = { x: 50, y: 60, w: 200, h: 100, band: 30, t: { tick: 12, title: 14, legend: 12, note: 10 } };
    drawHeaderBand(ctx, rect, bandCells(["6 to 10", "6 to 10", "very long header text indeed", "x"], [0.125, 0.375, 0.625, 0.875]), "#888");
    expect(calls).toContain("fillRect:50,30,201,30");
    expect(calls).toContain("fill=#C5DBED");
    expect(calls.filter((c) => c.startsWith("lineTo")).length).toBe(2); // a divider between each pair of cells, from the band's top to the frame
    const texts = calls.filter((c) => c.startsWith("fillText:"));
    expect(texts).toHaveLength(3);
    expect(texts[1]).toContain("…"); // cut to its cell, never over the divider or the frame
    drawHeaderBand(ctx, { ...rect, band: 0 }, [], "#888");
  });
});
