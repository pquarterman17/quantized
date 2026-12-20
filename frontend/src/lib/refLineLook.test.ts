// A reference line's own look and a shade's opacity (plan item 56): the numbers the export is pinned to
// (tests/fixtures/wire/refline_look.json, tests/test_figure_refline_look.py), the draw, the double-click, and that an old line
// draws as before.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { LEGACY_REF_DASH, refLabelSpec, refLabelText, refLineStyle } from "./refLineLook";
import { refLineLookWire } from "./refLineLookWire";
import type { RefLine } from "./types";
import { useFigureDialog } from "../store/figureDialogs";
import { drawRegionShades, refLinePlugin } from "./uplotRegionShades";

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "refline_look.json"), "utf8"),
) as {
  legacy_dash: number[];
  labels: { axis: "x" | "y"; pos: "s" | "m" | "e"; side: "a" | "b"; spec: { frac: number; ha: string; va: string; dx: number; dy: number; tick: string } }[];
  wire: { name: string; line: Pick<RefLine, "value" | "label" | "look">; wire: object }[];
};

describe("the numbers the export shares", () => {
  it("the legacy dash", () => expect([...LEGACY_REF_DASH]).toEqual(F.legacy_dash));
  it.each(F.labels)("label $axis $pos $side", (c) => {
    const s = refLabelSpec(c.axis, c.pos, c.side);
    expect({ frac: s.frac, ha: s.ha, va: s.va, dx: s.dx, dy: s.dy, tick: s.tick }).toEqual(c.spec);
  });
  it.each(F.wire)("the wire keys: $name", (c) => expect(refLineLookWire(c.line)).toEqual(c.wire));
});

describe("a line's style", () => {
  it("no look = the dashed ink hairline every line had", () => {
    expect(refLineStyle({}, "#888")).toEqual({ stroke: "#888", width: 1, dash: [5, 4], alpha: 1 });
  });
  it("its own colour, width, dash and opacity", () => {
    expect(refLineStyle({ look: { c: "#ff0000", w: 3, ds: "solid", o: 0.5 } }, "#888")).toEqual({ stroke: "#ff0000", width: 3, dash: [], alpha: 0.5 });
    expect(refLineStyle({ look: { ds: "dotted" } }, "#888").dash).toEqual([2, 4]);
  });
  it("the value is the label only when none is typed", () => {
    expect(refLabelText({ value: 3.14159, look: { sv: true } })).toBe("3.142");
    expect(refLabelText({ value: 3, label: "Tc", look: { sv: true } })).toBe("Tc");
    expect(refLabelText({ value: 3 })).toBeUndefined();
  });
});

function drawCtx() {
  const rec = { widths: [] as number[], dashes: [] as number[][], alphas: [] as number[], strokeStyles: [] as string[], texts: [] as { t: string; x: number; y: number; align: string; base: string }[], strokes: 0 };
  const ctx = {
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, moveTo() {}, lineTo() {}, fillRect() {},
    setLineDash(d: number[]) { rec.dashes.push(d); },
    stroke() { rec.strokes++; rec.widths.push(ctx.lineWidth); rec.alphas.push(ctx.globalAlpha); rec.strokeStyles.push(String(ctx.strokeStyle)); },
    fillText(t: string, x: number, y: number) { rec.texts.push({ t, x, y, align: ctx.textAlign, base: ctx.textBaseline }); },
    measureText: (t: string) => ({ width: t.length * 6 }),
    lineWidth: 1, globalAlpha: 1, strokeStyle: "", fillStyle: "", font: "10px sans-serif", textAlign: "left", textBaseline: "alphabetic",
  };
  return { ctx, rec };
}
const U = (ctx: unknown) => ({
  ctx, bbox: { left: 10, top: 20, width: 200, height: 100 }, scales: { x: {}, y: {} },
  valToPos: (v: number, s: string) => (s === "x" ? 10 + v : 120 - v),
}) as unknown as uPlot;
const drawLines = (lines: RefLine[]) => {
  const { ctx, rec } = drawCtx();
  (refLinePlugin(lines, "#888").hooks.draw as (u: uPlot) => void)(U(ctx));
  return rec;
};

describe("drawing reference lines", () => {
  it("an old line is drawn as before: 1 px, dashed 5/4, the ink, full opacity, no label placement", () => {
    const rec = drawLines([{ id: "a", axis: "y", value: 50, label: "Tc" }]);
    expect(rec.widths).toEqual([1]);
    expect(rec.dashes.at(-1)).toEqual([5, 4]);
    expect(rec.alphas).toEqual([1]);
    expect(rec.strokeStyles).toEqual(["#888"]);
    // box left = left + 2, bottom = line y 70 - 4 = 66 and 13 high (8 + 2 + 2 x 1.5): top 53; text a pad in, on its ascent
    expect(rec.texts).toEqual([{ t: "Tc", x: 13.5, y: 62.5, align: "left", base: "alphabetic" }]);
  });
  it("colour, width, dash and opacity of its own", () => {
    const rec = drawLines([{ id: "a", axis: "x", value: 50, look: { c: "#ff0000", w: 3, ds: "dashdot", o: 0.4 } }]);
    expect(rec.widths).toEqual([3]);
    expect(rec.dashes.at(-1)).toEqual([8, 4, 2, 4]);
    expect(rec.alphas).toEqual([0.4]);
    expect(rec.strokeStyles).toEqual(["#ff0000"]);
  });
  it("a label with a place stands where the spec says (horizontal line, end, below)", () => {
    const rec = drawLines([{ id: "a", axis: "y", value: 50, label: "Tc", look: { lp: "e", la: "b" } }]);
    // The box (text 12 px wide + 2 x 1.5 pad, a font box of 8 + 2 high + 2 x 1.5) hangs 4 px under the line (70) and ends 2 px
    // inside the right frame edge (10 + 200 - 2 = 208): left 193, top 74; the text starts a pad in, on its ascent (8).
    expect(rec.texts).toEqual([{ t: "Tc", x: 194.5, y: 83.5, align: "left", base: "alphabetic" }]);
  });
  it("the value as the label, on a vertical line at its start, right of it", () => {
    const rec = drawLines([{ id: "a", axis: "x", value: 50, look: { sv: true } }]);
    // Box left = 60 + 4 (clear of its line), top = 20 + 2 (clear of the frame, no ticks); the text a 1.5 pad in, on its ascent (8)
    expect(rec.texts).toEqual([{ t: "50", x: 65.5, y: 31.5, align: "left", base: "alphabetic" }]);
  });
});

describe("a shade's opacity", () => {
  const shade = { id: "s", x1: 0, x2: 5, y1: 0, y2: 5, fill: "#336699" };
  const alphas = (shades: typeof shade[]) => {
    const seen: number[] = [];
    const ctx = { save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, fillRect() { seen.push(ctx.globalAlpha); }, globalAlpha: 1, fillStyle: "" };
    drawRegionShades(U(ctx), shades as never);
    return seen;
  };
  it("the one fixed number when unset, its own when set", () => {
    expect(alphas([shade, { ...shade, opacity: 0.7 } as never])).toEqual([0.25, 0.7]);
  });
});

describe("a double-click on a reference line", () => {
  afterEach(() => { document.body.innerHTML = ""; useFigureDialog.setState({ open: null }); });
  it("opens its popup; a single press only starts a drag", () => {
    const root = document.createElement("div");
    const over = document.createElement("div");
    root.appendChild(over);
    document.body.appendChild(root);
    const u = { ...U({}), over, root, redraw: vi.fn(), posToVal: (v: number) => v } as unknown as uPlot;
    const onMove = vi.fn();
    const plugin = refLinePlugin([{ id: "r1", axis: "x", value: 50 }], "#888", { interactive: true, onMove });
    (plugin.hooks.ready as (u: uPlot) => void)(u);
    const mouse = (type: string) => new MouseEvent(type, { clientX: 60, clientY: 40, button: 0, bubbles: true, cancelable: true });
    over.dispatchEvent(mouse("mousedown"));
    document.dispatchEvent(mouse("mouseup"));
    expect(useFigureDialog.getState().open).toBeNull();
    over.dispatchEvent(mouse("mousedown"));
    expect(useFigureDialog.getState().open).toEqual({ kind: "refLine", id: "r1" });
  });
});
