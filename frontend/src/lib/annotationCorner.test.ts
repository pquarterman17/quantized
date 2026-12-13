// An imported Origin note is a plain text box at its corner (F-347): the same case the export asserts
// (tests/fixtures/wire/note_corner.json, tests/test_figure_note_text.py), the draw, the hit test, a reversed axis
// and what is saved.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { annotationBox, annotationLayout } from "./annotationGeometry";
import { annotationHit, overlayFrame } from "./turnedOverlayHit";
import { hitTestAnnotationBody } from "./annotationHit";
import { mergeFigureOverrides } from "./figureOverrides";
import { sanitizeFigureOverrides } from "./figureOverridesSanitize";
import { viewOverrides } from "./figureViewOverrides";
import { originFigureAnnotations } from "./originFigureSelection";
import type { OriginFigure } from "./originFigureTypes";
import { defaultPlotView, sanitizeAnnotations } from "./plotview";
import { regionDecorSettled } from "./regionDecorLoader";
import { annotationPlugin } from "./uplotAnnotations";
import type { Annotation } from "./types";
import type uPlot from "uplot";

beforeAll(() => regionDecorSettled);

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "note_corner.json"), "utf8"),
) as {
  line_spacing: number;
  cases: { name: string; text: string; font_px: number; lines: number; rows: string[] }[];
  edges: { name: string; corner: "bl" | "tr" | "br"; text: string; font_px: number; lines: number; left_w: number; top_lines: number }[];
  centred: { name: string; corner: "tc" | "bc"; text: string; font_px: number; lines: number; top_lines: number }[];
};

/** A recording canvas stub: 6 px per character, y grows downward, `flip` mirrors x like a reversed axis. */
function stub(flip = false) {
  const texts: { text: string; x: number; y: number; align: string }[] = [];
  const dots: { x: number; y: number }[] = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, fill() {},
    arc(x: number, y: number) { dots.push({ x, y }); },
    measureText: (t: string) => ({ width: t.length * 6 }) as TextMetrics,
    fillText(text: string, x: number, y: number) { texts.push({ text, x, y, align: ctx.textAlign }); },
    fillStyle: "", font: "", textBaseline: "", textAlign: "right",
  };
  const valToPos = (v: number, scale: string) => (scale === "x" ? (flip ? 200 - v : v) : 100 - v);
  const u = { ctx, bbox: { left: 10, top: 5, width: 100, height: 80 }, valToPos, scales: { x: {}, y: {} } };
  return { u: u as unknown as uPlot, texts, dots };
}
const draw = (anns: Annotation[], flip = false) => {
  const s = stub(flip);
  // @ts-expect-error — a minimal stub stands in for a real uPlot instance
  annotationPlugin(anns, "#fff", "11px mono").hooks.draw?.(s.u);
  return s;
};

describe("a corner note on screen, against the export's wire case", () => {
  it.each(F.cases)("$name: the point is the text's top-left corner, no dot, lines kept", (c) => {
    const a: Annotation = { id: "n", x: 50, y: 30, text: c.text, size: c.font_px, corner: true };
    const s = draw([a]);
    expect(s.dots).toHaveLength(0);
    expect(s.texts.map((t) => t.text)).toEqual(c.rows);
    const lh = c.font_px * F.line_spacing;
    s.texts.forEach((t, i) => {
      expect(t.align).toBe("left");
      expect(t.x).toBe(50); // left edge ON the point: no 6 px offset
      expect(t.y).toBeCloseTo(70 + lh * (i + 1), 9); // y px = 100 - 30; the first baseline is one line below the top
    });
    const box = annotationBox(annotationLayout(s.u, a, "11px mono")!);
    expect(box.left).toBe(50);
    expect(box.top).toBe(70); // the top edge ON the point
    expect(box.height).toBeCloseTo(lh * c.lines, 9);
    expect(box.width).toBe(Math.max(...c.rows.map((r) => r.length)) * 6);
  });

  it("an annotation without the flag keeps the dot and the label above and right of it, byte for byte", () => {
    const s = draw([{ id: "a", x: 50, y: 30, text: "Tc" }]);
    expect(s.dots).toEqual([{ x: 50, y: 70 }]);
    expect(s.texts).toEqual([{ text: "Tc", x: 56, y: 68, align: "left" }]);
  });

  it("a line break in an annotation that is not a corner note stays one line, as before", () => {
    expect(draw([{ id: "a", x: 50, y: 30, text: "a\nb" }]).texts).toHaveLength(1);
  });

  it("a note is never flipped to the left of its point near the right edge (the flip is for dot labels)", () => {
    const s = draw([{ id: "n", x: 105, y: 30, text: "a long note here", corner: true }]);
    expect(s.texts[0].x).toBe(105);
    expect(s.texts[0].align).toBe("left");
  });

  it("on a reversed axis the text still reads left to right from the corner that is left on the screen", () => {
    const s = draw([{ id: "n", x: 150, y: 30, text: "two\nlines", corner: true }], true); // x 150 -> screen 50
    expect(s.texts.map((t) => [t.x, t.align])).toEqual([[50, "left"], [50, "left"]]);
  });
});

describe("selecting a corner note (no dot)", () => {
  const hitOf = (a: Annotation) => {
    const { u } = stub();
    const l = annotationLayout(u, a, "11px mono")!;
    return { ...annotationHit(l, overlayFrame(u)), id: a.id };
  };
  const note: Annotation = { id: "n", x: 50, y: 30, text: "Slope = 1.9", corner: true };

  it("is hit inside its text box and not by a dot's 8 px tolerance around the corner", () => {
    const g = hitOf(note);
    expect(g.noDot).toBe(true);
    expect(hitTestAnnotationBody([g], { x: 60, y: 76 })).toBe("n"); // inside the box
    expect(hitTestAnnotationBody([g], { x: 46, y: 66 })).toBeNull(); // 4 px outside the corner: a dot would hit
  });

  it("a dot-and-label annotation is still hit at its dot", () => {
    const g = hitOf({ id: "d", x: 50, y: 30, text: "Tc" });
    expect(g.noDot).toBeUndefined();
    expect(hitTestAnnotationBody([g], { x: 52, y: 70 })).toBe("d");
  });

  it("the box covers every line, so the resize handle sits at the bottom right of the last", () => {
    const g = hitOf({ ...note, text: "a\nb\nc" });
    expect(g.box.height).toBeCloseTo(11 * 1.3 * 3, 9);
    expect(g.handle).toEqual({ x: g.box.left + g.box.width, y: g.box.top + g.box.height });
  });
});

describe("what is saved and exported", () => {
  it("round-trips the saved-view sanitizer; absent or false stays absent, a stray truthy value is read as the plain corner", () => {
    const out = sanitizeAnnotations(JSON.parse(JSON.stringify([
      { id: "a", x: 1, y: 2, text: "n", corner: true },
      { id: "b", x: 1, y: 2, text: "n" },
      { id: "c", x: 1, y: 2, text: "n", corner: false },
    ])));
    expect(out[0].corner).toBe(true);
    expect(out.slice(1).some((a) => "corner" in a)).toBe(false);
    // F-365: the eager sanitizer keeps any truthy value (the bundle has no room for a value check); every reader that
    // draws or exports one treats all but "tc" / "bc" as the top-left corner, so a stray value is never a new look
    const stray = sanitizeAnnotations([{ id: "c", x: 50, y: 30, text: "n", corner: 1 }])[0];
    const s = stub();
    // @ts-expect-error — a minimal stub stands in for a real uPlot instance
    annotationPlugin([stray], "#fff", "11px mono").hooks.draw?.(s.u);
    expect(s.dots).toHaveLength(0);
    expect(s.texts[0].x).toBe(50);
    expect(viewOverrides({ ...defaultPlotView(), annotations: [stray] } as never)?.annotations?.[0]?.corner).toBe(true);
  });

  it("rides the export request only when set, and survives the stored-override sanitizer", () => {
    const v = { ...defaultPlotView(), annotations: [{ id: "a", x: 1, y: 2, text: "n", corner: true as const }, { id: "b", x: 1, y: 2, text: "m" }] };
    const ann = viewOverrides(v)?.annotations;
    expect(ann?.[0]).toMatchObject({ corner: true });
    expect(ann?.[1] && "corner" in ann[1]).toBe(false);
    expect(mergeFigureOverrides(viewOverrides(v), undefined)?.annotations?.[0]).toMatchObject({ corner: true });
    const kept = sanitizeFigureOverrides({ annotations: [{ x: 1, y: 2, text: "a", corner: true }, { x: 1, y: 2, text: "b", corner: false }] });
    expect(kept?.annotations?.[0]).toMatchObject({ corner: true });
    expect(kept?.annotations?.[1] && "corner" in kept.annotations[1]).toBe(false);
  });
});

describe("an imported Origin note", () => {
  const fig = (o: Partial<OriginFigure>) => ({ x_from: 0, x_to: 10, y_from: 0, y_to: 100, annotation_marks: [{ text: "Slope = 1.9", x: 3, y: 50 }], ...o }) as OriginFigure;

  it("is a corner note at its decoded position", () => {
    expect(originFigureAnnotations([fig({})], "k")[0]).toMatchObject({ corner: true, x: 3, y: 50, text: "Slope = 1.9" });
  });

  it("outside the frame is pulled in with the wide margin at the SCREEN bottom, on a reversed y axis too", () => {
    const m = [{ text: "below", x: 3, y: -9 }, { text: "above", x: 3, y: 112 }];
    const fwd = originFigureAnnotations([fig({ annotation_marks: m })], "k");
    expect(fwd[0].y).toBeCloseTo(8, 9); // 8% above the bottom
    expect(fwd[1].y).toBeCloseTo(98, 9); // 2% below the top
    // y stored in the drawn direction (100 at the bottom, 0 at the top): the data-high edge is the bottom
    const rev = originFigureAnnotations([fig({ y_from: 100, y_to: 0, annotation_marks: [{ text: "below", x: 3, y: 109 }, { text: "above", x: 3, y: -12 }] })], "k");
    expect(rev[0].y).toBeCloseTo(92, 9); // 8% of the span above the screen bottom (data 100)
    expect(rev[1].y).toBeCloseTo(2, 9); // 2% below the screen top (data 0)
  });
});

describe("a note on its bottom-left, top-right or bottom-right (F-1001), against the export's wire case", () => {
  it.each(F.edges)("$name: the box stands on the point as the anchor says", (c) => {
    const a: Annotation = { id: "n", x: 50, y: 30, text: c.text, size: c.font_px, corner: c.corner };
    const s = draw([a]);
    expect(s.dots).toHaveLength(0);
    const lh = c.font_px * F.line_spacing;
    const box = annotationBox(annotationLayout(s.u, a, "11px mono")!);
    expect(box.left).toBeCloseTo(50 + c.left_w * box.width, 9);
    expect(box.top).toBeCloseTo(70 + c.top_lines * lh, 9); // y px = 100 - 30
  });

  it("an Origin mark with the anchor becomes that corner, and its turn and frame come with it", () => {
    const fig = {
      x_from: 0, x_to: 10, y_from: 0, y_to: 10, x_log: false, y_log: false,
      annotation_marks: [
        { text: "a", x: 5, y: 5, anchor: "tr", rot: 90, frame: { stroke: "#ff0000", fill: "#00ff00", opacity: 0.5 }, frame_pt: 1 },
        { text: "b", x: 5, y: 5, frame: { fill: "#00ff00" } },
      ],
    } as unknown as OriginFigure;
    const [a, b] = originFigureAnnotations([fig], "k");
    expect([a.corner, a.look?.rot, a.look?.bw, a.frame]).toEqual(["tr", 90, 1, { stroke: "#ff0000", fill: "#00ff00", opacity: 0.5 }]);
    expect([b.look?.bw, b.frame]).toEqual([0, { fill: "#00ff00" }]); // a fill alone draws no line
  });
});

describe("a centred note (F-365), against the export's wire case", () => {
  it.each(F.centred)("$name: the box is centred on the point and stands or hangs as the anchor says", (c) => {
    const a: Annotation = { id: "n", x: 50, y: 30, text: c.text, size: c.font_px, corner: c.corner };
    const s = draw([a]);
    expect(s.dots).toHaveLength(0);
    const lh = c.font_px * F.line_spacing;
    const box = annotationBox(annotationLayout(s.u, a, "11px mono")!);
    const width = Math.max(...c.text.split("\n").map((r) => r.length)) * 6;
    expect(box.width).toBe(width);
    expect(box.left + box.width / 2).toBeCloseTo(50, 9); // centred ON the point
    expect(box.top).toBeCloseTo(70 + c.top_lines * lh, 9); // y px = 100 - 30
    expect(s.texts.map((t) => t.x)).toEqual(c.text.split("\n").map(() => 50 - width / 2));
  });

  it("is kept by the three places that read an annotation back", () => {
    const a: Annotation = { id: "n", x: 1, y: 2, text: "***", corner: "bc" };
    expect(viewOverrides({ ...defaultPlotView(), annotations: [a] } as never)?.annotations?.[0]?.corner).toBe("bc");
    expect(sanitizeFigureOverrides({ annotations: [{ x: 1, y: 2, text: "*", corner: "tc" }] })?.annotations?.[0].corner).toBe("tc");
    expect(sanitizeAnnotations([{ ...a }])[0].corner).toBe("bc");
    // a hand-edited value is kept by the (byte-tight) sanitizer and read as the plain corner note by every reader
    expect(sanitizeAnnotations([{ ...a, corner: "tl" }])[0].corner).toBe("tl");
    expect(viewOverrides({ ...defaultPlotView(), annotations: [{ ...a, corner: "tl" as never }] } as never)?.annotations?.[0]?.corner).toBe(true);
    expect(sanitizeAnnotations([{ ...a, corner: false }])[0].corner).toBeUndefined();
  });

  it("an Origin mark with an anchor becomes a centred note; one without stays a corner note", () => {
    const fig = {
      x_from: 0, x_to: 10, y_from: 0, y_to: 10, x_log: false, y_log: false,
      annotation_marks: [{ text: "***", x: 5, y: 5, anchor: "tc" }, { text: "a", x: 5, y: 5 }],
    } as unknown as OriginFigure;
    expect(originFigureAnnotations([fig], "k").map((a) => a.corner)).toEqual(["tc", true]);
  });
});
