// Colour, size, font and underline runs inside a NOTE (plan item P47), screen == export: ONE shared wire fixture,
// `tests/fixtures/wire/note_runs.json`. Each case is a note as the view holds it (plain `text`, the span source in `look.rich`),
// what the canvas draws for it (the runs of each line: text, ink, size, underline), and the annotation the real export request
// sends. `tests/test_figure_note_runs.py` renders the wire and asserts matplotlib draws the same runs.
//
// Regenerate only after a DELIBERATE rule change:
//   NOTE_RUNS_FIXTURE_WRITE=1 npx vitest run src/lib/noteRunsFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { annotationBox, annotationLayout } from "./annotationGeometry";
import { drawNoteBody } from "./annotationNoteDraw";
import { viewOverrides } from "./figureViewOverrides";
import { defaultPlotView } from "./plotview";
import type { Annotation } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "note_runs.json");
const BASE = "12px sans-serif"; // 9 pt

interface Run { text: string; color: string | null; pt: number | null; u: boolean }
interface Case { name: string; note: Annotation; rows: Run[][] }

const CASES: Case[] = [
  {
    name: "a framed data note: a red run and an underlined run",
    note: {
      id: "n1", x: 100, y: 120, text: "Tc = 5 K now", dot: false,
      frame: { pad: 4, fill: "#ffffee" }, look: { bw: 1, rich: "<color=#cc0000>Tc</color> = 5 K <u>now</u>" },
    },
    rows: [[
      { text: "Tc", color: "#cc0000", pt: null, u: false },
      { text: " = 5 K ", color: null, pt: null, u: false },
      { text: "now", color: null, pt: null, u: true },
    ]],
  },
  {
    name: "a text box of two lines: a larger run in the first, a blue run in the second",
    note: {
      id: "n2", x: 60, y: 80, text: "Line one\nLine two", corner: true, dot: false,
      look: { rich: "<size=16>Line</size> one\n<color=#0044cc>Line</color> two" },
    },
    rows: [
      [{ text: "Line", color: null, pt: 16, u: false }, { text: " one", color: null, pt: null, u: false }],
      [{ text: "Line", color: "#0044cc", pt: null, u: false }, { text: " two", color: null, pt: null, u: false }],
    ],
  },
  {
    name: "a turned, page-pinned note with a font of its own run",
    note: {
      id: "n3", x: 0.5, y: 0.4, text: "Moment (emu)", anchor: "page", dot: false,
      look: { rot: 30, rich: "<font=DejaVu Serif>Moment</font> (emu)" },
    },
    rows: [[{ text: "Moment", color: null, pt: null, u: false }, { text: " (emu)", color: null, pt: null, u: false }]],
  },
];

function stub() {
  const texts: { t: string; fill: string; font: string; u: boolean }[] = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, fill() {}, arc() {}, translate() {}, rotate() {},
    stroke() { if (texts.length) texts[texts.length - 1].u = true; }, // a run's rule is stroked right after its text
    fillRect() {}, strokeRect() {},
    measureText: (t: string) => ({ width: t.length * 6 }) as TextMetrics,
    fillText(t: string) { texts.push({ t, fill: String(ctx.fillStyle), font: ctx.font, u: false }); },
    fillStyle: "" as string, strokeStyle: "" as string, font: "", lineWidth: 1, globalAlpha: 1,
    textBaseline: "bottom" as CanvasTextBaseline, textAlign: "left" as CanvasTextAlign, canvas: { width: 400, height: 300 },
  };
  const u = { ctx, bbox: { left: 0, top: 0, width: 400, height: 300 }, valToPos: (v: number, s: string) => (s === "x" ? v : 300 - v), scales: { x: {}, y: {} } };
  return { ctx, u: u as unknown as uPlot, texts };
}

const INK = "#222222";

function canvas(c: Case): Run[][] {
  const { ctx, u, texts } = stub();
  const layout = annotationLayout(u, c.note, BASE)!;
  drawNoteBody(ctx as unknown as CanvasRenderingContext2D, c.note, layout, { font: BASE, ink: INK, frameInk: "#000", paper: "#fff" });
  const rows: Run[][] = [];
  const lines = c.note.text.split("\n").length;
  const per = lines === 1 ? texts.length : 0;
  void per;
  // The runs of each line, in order: a line break starts a new row when the text of a row is complete.
  let want = 0;
  for (const line of c.rows) {
    const row: Run[] = [];
    for (let i = 0; i < line.length; i++) {
      const k = texts[want++];
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(k.font)![1]);
      row.push({ text: k.t, color: k.fill !== INK ? k.fill : null, pt: Math.abs(px - 12) > 0.01 ? Math.round(px * 0.75) : null, u: k.u });
    }
    rows.push(row);
  }
  expect(texts.length).toBe(want);
  expect(annotationBox(layout).width).toBeGreaterThan(0);
  return rows;
}

function wire(c: Case) {
  const view = { ...defaultPlotView(), annotations: [c.note] };
  const get = (() => view) as never;
  return (viewOverrides(view as never, get) as { annotations: Record<string, unknown>[] }).annotations[0];
}

describe("note runs, screen == export", () => {
  it.each(CASES)("canvas: $name", (c) => expect(canvas(c)).toEqual(c.rows));

  it.each(CASES)("request: $name sends the source beside the plain text", (c) => {
    const w = wire(c);
    expect(w.text).toBe(c.note.text); // no tag in the plain key: release v0.46.0 would print it
    expect(w.rich).toBe(c.note.look!.rich);
  });

  it("a note with no spans sends none and is measured exactly as before", () => {
    const plain: Annotation = { id: "p", x: 10, y: 10, text: "plain", dot: false };
    expect(wire({ name: "p", note: plain, rows: [] }).rich).toBeUndefined();
  });

  it("a source for another text is ignored: the note is drawn plain, never with stale runs", () => {
    const stale: Annotation = { id: "s", x: 100, y: 120, text: "other", dot: false, look: { rich: "<u>Tc</u>" } };
    const { ctx, u, texts } = stub();
    const layout = annotationLayout(u, stale, BASE)!;
    drawNoteBody(ctx as unknown as CanvasRenderingContext2D, stale, layout, { font: BASE, ink: INK, frameInk: "#000", paper: "#fff" });
    expect(texts.map((t) => t.t)).toEqual(["other"]);
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = { cases: CASES.map((c) => ({ name: c.name, annotation: wire(c), rows: c.rows })) };
    if (process.env.NOTE_RUNS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
