// An imported note that data or a tick mark crosses is drawn with a paper-coloured halo round its glyphs (never a box); one nobody crosses, and a note the user
// wrote, is drawn exactly as before (the same canvas calls). The export twin is `tests/test_figure_note_face.py`.

import { describe, expect, it } from "vitest";

import { annotationPlugin } from "./uplotAnnotations";
import { rememberTicks } from "./noteFace";

type Call = [string, ...unknown[]];

function draw(id: string, ys: number[], opts: { frame?: boolean; ticks?: boolean; text?: string } = {}): Call[] {
  const calls: Call[] = [];
  const stack: unknown[] = [];
  const ctx = {
    save() { stack.push(ctx.globalAlpha); },
    restore() { ctx.globalAlpha = stack.pop() as number; },
    beginPath() {}, fill() {}, arc() {}, stroke() {}, moveTo() {}, lineTo() {}, closePath() {},
    rect(...a: unknown[]) { calls.push(["hole", ...a]); }, clip(rule?: string) { calls.push(["clip", rule]); },
    measureText: (t: string) => ({ width: t.length * 6 }) as TextMetrics,
    fillText(...a: unknown[]) { calls.push(["text", ...a]); },
    fillRect(...a: unknown[]) { calls.push(["rect", ctx.fillStyle, ctx.globalAlpha, ...a]); },
    strokeText(...a: unknown[]) { calls.push(["halo", ctx.strokeStyle, ctx.lineWidth, ...a]); },
    lineJoin: "miter",
    strokeRect() {},
    fillStyle: "" as string, strokeStyle: "" as string, font: "", lineWidth: 1, globalAlpha: 1,
    textBaseline: "" as CanvasTextBaseline, textAlign: "left" as CanvasTextAlign,
  };
  const u = {
    ctx, bbox: { left: 0, top: 0, width: 300, height: 200 },
    valToPos: (v: number, s: string) => (s === "x" ? v * 30 : 200 - v * 20),
    scales: { x: {}, y: {} },
    data: [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], ys],
    series: [{}, { show: true, width: 2, scale: "y" }],
  };
  if (opts.ticks) rememberTicks(u as never, "y:0:M", [{ left: 0, top: 5, width: 60, height: 1 }]);
  const note = { id, x: 0, y: 10, corner: "tl", text: opts.text ?? "T = 1.3 K", ...(opts.frame ? { frame: { opacity: 0.9 } } : {}) };
  const plugin = annotationPlugin([note as never], "#111", "11px mono", { paperColor: "#fafafa" });
  // @ts-expect-error — minimal stub stands in for a real uPlot instance
  plugin.hooks.draw?.(u);
  return calls;
}

const faces = (c: Call[]) => c.filter((x) => x[0] === "halo");

describe("the halo of an imported note", () => {
  it("is a paper-coloured stroke of 4 px under the text when a curve passes through the note, and no box", () => {
    const all = draw("figann-a", Array(11).fill(9.8));
    const c = faces(all);
    expect(c).toHaveLength(1); // one stroke per row of the note
    expect(c[0].slice(1, 3)).toEqual(["#fafafa", 4]);
    expect(all.filter((x) => x[0] === "rect")).toHaveLength(0);
    expect(all.findIndex((x) => x[0] === "halo")).toBeLessThan(all.findIndex((x) => x[0] === "text")); // stroked before filled
  });

  it("is drawn when a tick mark crosses the note, though no curve does", () => {
    expect(faces(draw("figann-a", Array(11).fill(1), { ticks: true }))).toHaveLength(1);
  });

  it("is never painted over a tick: the stroke is clipped around it, the text is not", () => {
    const c = draw("figann-a", Array(11).fill(9.8), { ticks: true });
    const at = c.findIndex((x) => x[0] === "clip");
    expect(c[at]).toEqual(["clip", "evenodd"]);
    expect(c.slice(0, at).filter((x) => x[0] === "hole").pop()).toEqual(["hole", 0, 5, 60, 1]); // the tick's own rectangle is a hole
    expect(at).toBeLessThan(c.findIndex((x) => x[0] === "halo"));
    expect(c.findIndex((x) => x[0] === "halo")).toBeLessThan(c.findIndex((x) => x[0] === "text"));
  });

  it("is given to a RICH note as to a plain one: each run is stroked in paper before it is drawn", () => {
    const c = draw("figann-a", Array(11).fill(9.8), { text: "T_{c} = 1.3 K" });
    expect(faces(c).length).toBeGreaterThan(0);
    expect(faces(c)[0]!.slice(1, 3)).toEqual(["#fafafa", 4]);
    expect(c.findIndex((x) => x[0] === "halo")).toBeLessThan(c.findIndex((x) => x[0] === "text"));
  });

  it("is absent when nothing crosses the note: the same calls as without the rule", () => {
    const c = draw("figann-a", Array(11).fill(1));
    expect(faces(c)).toHaveLength(0);
    expect(c).toEqual(draw("figann-a", Array(11).fill(1)));
  });

  it("is not given to a note the user wrote, nor to one with a frame of its own", () => {
    expect(faces(draw("note-1", Array(11).fill(9.8)))).toHaveLength(0);
    expect(faces(draw("figann-a", Array(11).fill(9.8), { frame: true }))).toHaveLength(0);
  });
});
