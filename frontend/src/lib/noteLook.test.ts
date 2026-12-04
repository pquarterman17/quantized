// A note's popup look (plan item 56): the wire keys and the turn the export is pinned to (tests/fixtures/wire/note_look.json,
// tests/test_figure_note_look.py), the draw of a rotated, bold, framed note, its hit test, and that an old note draws as before.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { annotationFont, annotationRichFont } from "./annotationFont";
import { annotationBox, annotationLayout } from "./annotationGeometry";
import { hitTestAnnotationBody } from "./annotationHit";
import { drawNoteBody, noteBorderPx } from "./annotationNoteDraw";
import { notePivot, noteRotation, turnPoint, unturnPoint } from "./noteRotate";
import { noteLookWire } from "./noteLookWire";
import { annotationHit, overlayFrame } from "./turnedOverlayHit";
import type { Annotation } from "./types";
import type uPlot from "uplot";

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "note_look.json"), "utf8"),
) as {
  wire: { name: string; look: NonNullable<Annotation["look"]>; wire: object }[];
  turn: { name: string; deg: number; pivot: [number, number]; point: [number, number]; expect: [number, number] }[];
  frames: { name: string; frame: NonNullable<Annotation["frame"]> & { width?: number }; font_pt: number; expect: { fc: string; ec: string; alpha: number; lw?: number } }[];
};

function stub() {
  const calls: string[] = [];
  const rec = { fills: [] as { style: string; alpha: number }[], strokes: [] as { style: string; width: number; alpha: number }[], fonts: [] as string[], texts: [] as { t: string; x: number; y: number; align: string }[], rotations: [] as number[] };
  const ctx = {
    save() {}, restore() {}, beginPath() {}, fill() {}, arc() {},
    translate() {}, rotate(a: number) { rec.rotations.push(a); },
    measureText: (t: string) => ({ width: t.length * 6 }) as TextMetrics,
    fillText(t: string, x: number, y: number) { rec.texts.push({ t, x, y, align: ctx.textAlign }); rec.fonts.push(ctx.font); },
    fillRect() { rec.fills.push({ style: String(ctx.fillStyle), alpha: ctx.globalAlpha }); },
    strokeRect() { rec.strokes.push({ style: String(ctx.strokeStyle), width: ctx.lineWidth, alpha: ctx.globalAlpha }); },
    fillStyle: "" as string, strokeStyle: "" as string, font: "", lineWidth: 1, globalAlpha: 1,
    textBaseline: "bottom" as CanvasTextBaseline, textAlign: "left" as CanvasTextAlign,
  };
  void calls;
  const u = { ctx, bbox: { left: 0, top: 0, width: 400, height: 300 }, valToPos: (v: number, s: string) => (s === "x" ? v : 300 - v), scales: { x: {}, y: {} } };
  return { ctx, u: u as unknown as uPlot, rec };
}

describe("the note look on the wire", () => {
  it.each(F.wire)("$name", (c) => expect(noteLookWire(c.look)).toEqual(c.wire));
});

describe("turning a note", () => {
  it.each(F.turn)("$name", (c) => {
    const p = turnPoint({ x: c.point[0], y: c.point[1] }, { x: c.pivot[0], y: c.pivot[1] }, c.deg);
    expect(p.x).toBeCloseTo(c.expect[0], 9);
    expect(p.y).toBeCloseTo(c.expect[1], 9);
    const back = unturnPoint(p, { x: c.pivot[0], y: c.pivot[1] }, c.deg);
    expect([back.x, back.y]).toEqual([expect.closeTo(c.point[0], 9), expect.closeTo(c.point[1], 9)]);
  });
  it("pivots: left-bottom for a label, the corner's own point for a text box", () => {
    const box = { left: 10, top: 20, width: 40, height: 15 };
    expect(notePivot(undefined, box)).toEqual({ x: 10, y: 35 });
    expect(notePivot(true, box)).toEqual({ x: 10, y: 20 });
    expect(notePivot("tc", box)).toEqual({ x: 30, y: 20 });
    expect(notePivot("bc", box)).toEqual({ x: 30, y: 35 });
  });
  it("no rotation for zero, a non-number or a turned plot", () => {
    expect(noteRotation({ look: { rot: 0 } })).toBe(0);
    expect(noteRotation({ look: { rot: 360 } })).toBe(0);
    expect(noteRotation({ look: { rot: 25 } })).toBe(25);
    expect(noteRotation({ look: { rot: 25 } }, true)).toBe(0);
    expect(noteRotation({})).toBe(0);
  });
});

describe("the note's frame", () => {
  it.each(F.frames)("$name: fill, line and opacity as the export", (c) => {
    const { ctx, rec } = stub();
    const look = c.frame.width === undefined ? undefined : { bw: c.frame.width };
    const frame = { ...c.frame };
    delete frame.width;
    const a: Pick<Annotation, "frame" | "look"> = { frame, look };
    // import the drawing the same way the plugin does
    return import("./annotationNoteDraw").then(({ drawNoteFrame }) => {
      drawNoteFrame(ctx as unknown as CanvasRenderingContext2D, { left: 0, top: 0, width: 10, height: 10 }, a, "#111111", "#ffffff");
      if (c.expect.fc === "none") expect(rec.fills).toEqual([]);
      else expect(rec.fills[0]?.alpha).toBeCloseTo(c.expect.alpha);
      if (c.expect.lw === 0) expect(rec.strokes).toEqual([]);
      else {
        expect(rec.strokes[0]?.alpha).toBeCloseTo(c.expect.alpha);
        expect(rec.strokes[0]?.width).toBeCloseTo(c.expect.lw === undefined ? 1 : c.expect.lw * (4 / 3));
      }
    });
  });
  it("no width = the one-pixel line every frame had", () => expect(noteBorderPx(undefined)).toBe(1));
});

describe("a note with a look", () => {
  const base = "12px sans-serif";
  it("keeps the plot's font until the note names its own", () => {
    expect(annotationFont(base, undefined, undefined)).toBe(base);
    expect(annotationFont(base, 16, {})).toBe("16px sans-serif");
    expect(annotationFont(base, 16, { b: true, i: true, family: "Arial" })).toBe('italic bold 16px "Arial", sans-serif');
    expect(annotationRichFont(base, 16, { b: true, i: true, family: "Arial" })).toEqual({ px: 16, family: '"Arial", sans-serif', weight: "bold", italic: true });
    expect(annotationRichFont(base, 16)).toEqual({ px: 16, family: "sans-serif" });
    // A serif or fixed-width family the browser lacks falls back within its class, a sans one to the plot's own.
    const fam = (family: string) => annotationRichFont(base, 16, { family }).family;
    expect(fam("DejaVu Serif")).toBe('"DejaVu Serif", serif, sans-serif');
    expect(fam("Times New Roman")).toBe('"Times New Roman", serif, sans-serif');
    expect(fam("Courier New")).toBe('"Courier New", monospace, sans-serif');
    expect(fam("DejaVu Sans Mono")).toBe('"DejaVu Sans Mono", monospace, sans-serif');
    expect(fam("Microsoft Sans Serif")).toBe('"Microsoft Sans Serif", sans-serif');
  });
  it("draws bold, italic and in its own colour, and turns the canvas about its pivot", () => {
    const { u, ctx, rec } = stub();
    const a: Annotation = { id: "n", x: 100, y: 100, text: "Tc", dot: false, corner: true, look: { b: true, i: true, rot: 90, color: "#ff0000" } };
    const layout = annotationLayout(u, a, base)!;
    expect(layout.rot).toBe(90);
    expect(layout.pivot).toEqual({ x: 100, y: 200 });
    drawNoteBody(ctx as unknown as CanvasRenderingContext2D, a, layout, { font: base, ink: "#ff0000", frameInk: "#000", paper: "#fff" });
    expect(rec.rotations).toEqual([-Math.PI / 2]);
    expect(rec.fonts[0]).toBe("italic bold 12px sans-serif");
    expect(rec.texts[0]!.t).toBe("Tc");
  });
  it("an old note draws as before: no rotation, the plot's font, nothing turned", () => {
    const { u, ctx, rec } = stub();
    const a: Annotation = { id: "n", x: 100, y: 100, text: "old", dot: false };
    const layout = annotationLayout(u, a, base)!;
    expect(layout.rot).toBeUndefined();
    drawNoteBody(ctx as unknown as CanvasRenderingContext2D, a, layout, { font: base, ink: "#000", frameInk: "#000", paper: "#fff" });
    expect(rec.rotations).toEqual([]);
    expect(rec.fonts[0]).toBe(base);
  });
  it("a rotated note is hit where it is drawn, not where its unrotated box was", () => {
    const { u } = stub();
    // 90 degrees about the left-bottom: the 36 x 15.6 box stands up above the pivot.
    const a: Annotation = { id: "n", x: 100, y: 100, text: "abcdef", dot: false, look: { rot: 90 } };
    const layout = annotationLayout(u, a, "12px sans-serif")!;
    const hit = annotationHit(layout, overlayFrame(u));
    const g = [{ ...hit, id: "n", noDot: true }];
    const box = annotationBox(layout);
    const pivot = layout.pivot!;
    const along = { x: pivot.x - 6, y: pivot.y - 20 }; // up the turned text, its height to the left
    expect(hitTestAnnotationBody(g, along, 1)).toBe("n");
    expect(hitTestAnnotationBody(g, { x: box.left + box.width - 2, y: box.top + 2 }, 1)).toBeNull(); // the old place
  });
});
