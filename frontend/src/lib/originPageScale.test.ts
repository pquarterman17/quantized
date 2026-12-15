// The frontend half of the page scale (F-470 to F-479): what is Origin's and what the user's, the reference an export
// reproduces, the warning size, and an imported note's size and colour on the SCREEN.

import { describe, expect, it } from "vitest";

import { annotationLayout, noteLookPx } from "./annotationGeometry";
import { originFigureAnnotations } from "./originFigureSelection";
import type { OriginFigure } from "./types";
import type { SpatialPanel } from "./multipanel";
import { chosenPageSize, originFactor, originPageRef, originSizedKeys, originWidthIn, smallestTextPt, withOriginSized } from "./originPageScale";
import type { Annotation } from "./types";

const panel = (extra: Partial<SpatialPanel> = {}): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0,
  pageRect: { left: 0.1, top: 0.1, width: 0.8, height: 0.8 }, originWidthIn: 10, ...extra,
});

describe("what is Origin's size and what is the user's", () => {
  it("lists a field only while it equals the imported value", () => {
    expect(originSizedKeys({ width: 1.5, markerSize: 7, originPt: { width: 1.5, markerSize: 7 } })).toEqual(["width", "marker_size"]);
    expect(originSizedKeys({ width: 2, markerSize: 7, originPt: { width: 1.5, markerSize: 7 } })).toEqual(["marker_size"]); // edited width
    expect(originSizedKeys({ width: 2, markerSize: 9, originPt: { width: 1.5, markerSize: 7 } })).toEqual([]);
    expect(originSizedKeys({ width: 2 })).toEqual([]); // a plot that is not from Origin
    expect(originSizedKeys(undefined)).toEqual([]);
  });

  it("marks the wire styles of the plotted channels, in order, and leaves the others alone", () => {
    const out = withOriginSized([{ width: 1.5 }, null, { width: 3 }], [4, 5, 6], {
      4: { width: 1.5, originPt: { width: 1.5 } },
      6: { width: 3, originPt: { width: 1.5 } },
    });
    expect(out).toEqual([{ width: 1.5, origin_sized: ["width"] }, null, { width: 3 }]);
  });
});

describe("the reference an export reproduces", () => {
  it("is the whole page for Export page", () => {
    expect(originPageRef([panel()], null)).toEqual({ refWidthIn: 10, refFrac: 1 });
  });

  it("is the frames' box for Export figure: its width on Origin's page and its share of the figure", () => {
    const two = [panel(), panel({ pageRect: { left: 0.5, top: 0.1, width: 0.4, height: 0.8 } })]; // Origin: 0.1 .. 0.9 of 10 in
    const placed = two.map((p, i) => ({ ...p, pageRect: i === 0 ? { left: 0.1, top: 0.1, width: 0.5, height: 0.8 } : { left: 0.65, top: 0.1, width: 0.25, height: 0.8 } }));
    const ref = originPageRef(two, placed);
    expect(ref?.refWidthIn).toBeCloseTo(8, 9);
    expect(ref?.refFrac).toBeCloseTo(0.8, 9);
    expect(originFactor(ref!, 6)).toBeCloseTo((0.8 * 6) / 8, 9);
  });

  it("is nothing when the page's size, its resolution or a position did not decode", () => {
    expect(originPageRef([panel({ originWidthIn: undefined })], null)).toBeNull();
    expect(originPageRef([panel(), panel({ originWidthIn: 9 })], null)).toBeNull();
    expect(originWidthIn([])).toBeNull();
    expect(originPageRef([panel({ pageRect: undefined })], null)).toBeNull();
  });

  it("names the smallest text the export would print (FIXED: the tick size times the smallest ratio), notes the user resized not counted", () => {
    const p = panel({ originText: { x_title: 22, legend: 18, tick: 18 }, annotations: [{ id: "a", x: 0, y: 0, text: "t", look: { pt: 14 } }, { id: "b", x: 0, y: 0, text: "t", size: 8, look: { pt: 6 } }] });
    expect(smallestTextPt([p])).toBeCloseTo((10 * 14) / 18, 9); // the 14 pt note beside 18 pt ticks at a 10 pt tick size
    expect(smallestTextPt([p], 20)).toBeCloseTo((20 * 14) / 18, 9);
    expect(smallestTextPt([panel()])).toBeNull();
  });
});

describe("an imported note on the screen (Annotation.look)", () => {
  const note = (extra: Partial<Annotation> = {}): Annotation => ({ id: "n", x: 0.5, y: 0.5, text: "Delay = 6 h", corner: true, look: { pt: 18, fw: 600 }, ...extra });
  const font = "11px sans-serif";

  it("is FIXED: the plot's own note size times its ratio to Origin's tick size, whatever the plot's width", () => {
    const n = note({ look: { pt: 30, fw: 617, tk: 32 } }); // Figure_11 Graph2: a 30 pt note beside 32 pt ticks
    expect(noteLookPx(n, font)).toBeCloseTo((11 * 30) / 32, 9);
    expect(noteLookPx(n, "22px sans-serif")).toBeCloseTo((22 * 30) / 32, 9);
    expect(noteLookPx(note({ look: { pt: 18, fw: 600, tp: 20 } }), font)).toBeCloseTo((11 * 18) / (20 * 0.9), 9); // saved before `tk`: the title's size times 0.9
    expect(noteLookPx(note({ look: { pt: 18, fw: 600 } }), font)).toBe(11); // neither: the tick size itself
  });

  it("clamps the ratio to 0.6 .. 2.5 so a bad file cannot make huge or tiny text", () => {
    expect(noteLookPx(note({ look: { pt: 100, fw: 600, tk: 10 } }), font)).toBeCloseTo(11 * 2.5, 9);
    expect(noteLookPx(note({ look: { pt: 1, fw: 600, tk: 30 } }), font)).toBeCloseTo(11 * 0.6, 9);
  });

  it("is nothing for a note the user resized, a note without a frame width and a note of the plot's own look", () => {
    expect(noteLookPx(note({ size: 14 }), font)).toBeUndefined();
    expect(noteLookPx(note({ look: { pt: 18 } }), font)).toBeUndefined();
    expect(noteLookPx(note({ look: undefined }), font)).toBeUndefined();
    expect(noteLookPx(note({ look: { pt: Number.NaN, fw: 600 } }), font)).toBeUndefined();
  });

  it("sizes the note's layout (hit box and draw) from it", () => {
    const ctx = { font: "", measureText: (t: string) => ({ width: t.length * (parseFloat(ctx.font) || 10) * 0.5 }) };
    const u = {
      ctx, bbox: { left: 0, top: 0, width: 800, height: 400 }, scales: { y: {} },
      valToPos: (v: number) => v * 100,
    } as unknown as Parameters<typeof annotationLayout>[0];
    const big = annotationLayout(u, note({ look: { pt: 36, fw: 600, tk: 18 } }), font);
    const own = annotationLayout(u, note({ look: undefined }), font);
    expect(big?.size).toBeCloseTo(22, 9); // twice Origin's tick size
    expect(own?.size).toBeUndefined();
    expect(big!.textWidth).toBeGreaterThan(own!.textWidth * 1.9); // 22 px against 11 px
  });
});

describe("the apply path of an imported note", () => {
  it("keeps the record's size (with the frame's width in points) and colour on the note", () => {
    const fig = {
      x_from: 0, x_to: 1, y_from: 0, y_to: 1, x_log: false, y_log: false,
      frame: { left: 1000, top: 500, right: 4000, bottom: 2500 }, page: { width: 6000, height: 3000, resx: 600, resy: 600 },
      annotation_marks: [
        { text: "Delay = 6 h", x: 0.2, y: 0.5, font: 18, color: "#FF0000" },
        { text: "plain", x: 0.4, y: 0.5 },
      ],
    } as unknown as OriginFigure;
    const [red, plain] = originFigureAnnotations([fig], "k");
    expect(red.look).toEqual({ pt: 18, fw: 360, color: "#FF0000" }); // 3000 units / 600 per inch x 72 (no decoded tick size: no `tk`)
    expect(plain.look).toBeUndefined();
  });

  it("keeps the page's tick size beside the note's (`tk`: Origin's own, else the title's times 0.9) so the note draws at its ratio to the ticks", () => {
    const fig = (text_pt: Record<string, number>) => ({
      x_from: 0, x_to: 1, y_from: 0, y_to: 1, x_log: false, y_log: false, text_pt,
      frame: { left: 1000, top: 500, right: 4000, bottom: 2500 }, page: { width: 6000, height: 3000, resx: 600, resy: 600 },
      annotation_marks: [{ text: "Max = 447", x: 0.2, y: 0.5, font: 30 }],
    }) as unknown as OriginFigure;
    expect(originFigureAnnotations([fig({ tick: 32, y_title: 50 })], "k")[0].look).toMatchObject({ pt: 30, tk: 32, tp: 50 });
    expect(originFigureAnnotations([fig({ y_title: 40 })], "k")[0].look?.tk).toBeCloseTo(36, 9); // no decoded tick size: the title's times 0.9
    expect(originFigureAnnotations([fig({})], "k")[0].look?.tk).toBeUndefined();
  });
});

describe("chosenPageSize", () => {
  const page = { width: 11.41, height: 7.9733 }; // falcon: the dialog opens at 11.41 x 7.973 in
  const at = (v: Record<string, unknown>) => chosenPageSize(page, v);
  it("is Origin's size when nothing is typed", () => {
    expect(at({ width: 11.41, height: 7.973, unit: "in" })).toEqual({ w: 11.41, h: 7.9733 });
    expect(at({ width: "", height: "", unit: "cm" })).toEqual({ w: 11.41, h: 7.9733 });
  });
  it("lets the height follow a width typed alone, over the number the dialog opened with", () => {
    const c = at({ width: 3.445, height: 7.973, unit: "in" });
    expect(c.w).toBe(3.445);
    expect(c.h / c.w).toBeCloseTo(page.height / page.width, 9);
    expect(at({ width: "8.75", height: 7.973, unit: "cm" }).h).toBeCloseTo(((8.75 / 2.54) * page.height) / page.width, 9);
  });
  it("lets the width follow a height typed alone", () => {
    const c = at({ width: 11.41, height: 4, unit: "in" });
    expect(c.h).toBe(4);
    expect(c.w).toBeCloseTo((4 * page.width) / page.height, 9);
  });
  it("takes both when both are typed, and the opening numbers in another unit as that size", () => {
    expect(at({ width: 6, height: 6, unit: "in" })).toEqual({ w: 6, h: 6 });
    expect(at({ width: 11.41, height: 7.973, unit: "cm" }).w).toBeCloseTo(11.41 / 2.54, 9);
  });
});
