// A damaged `look` or shade opacity (plan item 56): every key of the note, shape, reference line and shade with three kinds of
// damage plus a non-finite number, and looks that are no object at all. A damaged key is as if absent: the plot draws, the popup opens
// and writes nothing untouched, and the export request carries none of it (the server's side of the same fixture is
// tests/test_figure_damaged_looks.py).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type uPlot from "uplot";

import FigureDialogs from "../components/overlays/figuredialogs/FigureDialogs";
import { openFigureDialog, useFigureDialog } from "../store/figureDialogs";
import { useApp } from "../store/useApp";
import { annotationLayout } from "./annotationGeometry";
import { drawNoteBody } from "./annotationNoteDraw";
import { viewOverrides } from "./figureViewOverrides";
import { readNoteLook, readRefLook, readShapeLook } from "./objectLookRead";
import { sanitizeAnnotations, sanitizeRefLines, sanitizeShapes } from "./plotviewDecor";
import { sanitizeRegionShades } from "./plotviewSanitize";
import { drawOneShape, shapeDrawStyle } from "./shapeDraw";
import type { Annotation, RefLine, RegionShade, Shape } from "./types";
import { drawRegionShades, refLinePlugin } from "./uplotRegionShades";

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "damaged_looks.json"), "utf8"),
) as {
  note: Record<string, unknown[]>; shape: Record<string, unknown[]>; refline: Record<string, unknown[]>;
  shade_opacity: unknown[]; whole: unknown[];
  wire_keys: Record<"note" | "shape" | "refline", Record<string, string>>;
};
const withNaN = (xs: unknown[]) => [...xs, NaN, Infinity];
const damaged = (spec: Record<string, unknown[]>) => Object.entries(spec).flatMap(([k, vs]) => withNaN(vs).map((v) => ({ [k]: v })));
const everyKeyAt = (spec: Record<string, unknown[]>, i: number) => Object.fromEntries(Object.entries(spec).map(([k, vs]) => [k, withNaN(vs)[i]]));
const wholes = [...F.whole, [], "{}"];

const stub = () => {
  const base: Record<string | symbol, unknown> = { canvas: { width: 300, height: 200 }, measureText: (t: string) => ({ width: t.length * 6 }) };
  const ctx = new Proxy(base, {
    get: (t, p) => (p in t ? t[p] : () => undefined),
    set: (t, p, v) => { t[p] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const u = { ctx, bbox: { left: 10, top: 10, width: 280, height: 180 }, scales: { x: {}, y: {} }, valToPos: (v: number, s: string) => (s === "x" ? 10 + v : 190 - v) } as unknown as uPlot;
  return { ctx, u };
};

describe("the reader", () => {
  it.each([...damaged(F.note), ...wholes])("a note look %j is as if absent", (bad) => {
    const look = readNoteLook(bad);
    for (const v of Object.values(look ?? {})) expect(Number.isNaN(v)).toBe(false);
    expect(look === undefined || Object.keys(bad as object).every((k) => !(k in look!)) || typeof bad !== "object").toBe(true);
  });
  it("a valid key survives beside a damaged one", () => {
    expect(readNoteLook({ rot: 30, bw: "x", color: "#aabbcc", family: 5 })).toEqual({ rot: 30, color: "#aabbcc" });
    expect(readShapeLook({ hd: "se", hl: 1e6, ds: "dotted" })).toEqual({ hd: "se", ds: "dotted" });
    expect(readRefLook({ c: "red", w: 2, ds: "solid", o: 7 })).toEqual({ w: 2, ds: "solid" });
  });
  it.each(wholes)("a look that is no object (%j) is none", (w) => {
    expect(readNoteLook(w)).toBeUndefined();
    expect(readShapeLook(w)).toBeUndefined();
    expect(readRefLook(w)).toBeUndefined();
  });
});

describe("a damaged look is never kept, drawn or sent", () => {
  const cases = [0, 1, 2, 3].map((i) => i);
  it.each(cases)("the sanitizers keep an object look and drop one that is no object; the readers then clean the keys damaged in way %i", (i) => {
    const bad = everyKeyAt(F.note, i);
    const n = sanitizeAnnotations([{ id: "n", x: 1, y: 2, text: "t", look: bad }, ...wholes.map((w, j) => ({ id: `w${j}`, x: 1, y: 2, text: "t", look: w }))]);
    expect(n[0]!.look).toBeDefined(); // the eager path checks the type only
    expect(readNoteLook(n[0]!.look)).toBeUndefined(); // every key is damaged: none is read
    expect(n.slice(1).every((a) => a.look === undefined)).toBe(true);
    const s = sanitizeShapes([{ id: "s", kind: "arrow", x1: 0, y1: 0, x2: 1, y2: 1, look: everyKeyAt(F.shape, i) }, ...wholes.map((w, j) => ({ id: `w${j}`, kind: "arrow", x1: 0, y1: 0, x2: 1, y2: 1, look: w }))]);
    expect(readShapeLook(s[0]!.look)).toBeUndefined();
    expect(s.slice(1).every((a) => a.look === undefined)).toBe(true);
    const r = sanitizeRefLines([{ id: "r", axis: "x", value: 1, look: everyKeyAt(F.refline, i) }, ...wholes.map((w, j) => ({ id: `w${j}`, axis: "x", value: 1, look: w }))]);
    expect(readRefLook(r[0]!.look)).toBeUndefined();
    expect(r.slice(1).every((a) => a.look === undefined)).toBe(true);
    const sh = sanitizeRegionShades(withNaN(F.shade_opacity).map((o, j) => ({ id: `s${j}`, x1: 0, x2: 1, y1: 0, y2: 1, fill: "#336699", opacity: o })));
    expect(sh.every((a) => a.opacity === undefined)).toBe(true);
  });

  // The store can hold a damaged object another way (a test, a bug): the readers at the drawing, the popup and the wire hold too.
  const raw = (i: number) => ({
    note: { id: "n1", x: 20, y: 30, text: "t", frame: { pad: 4 }, look: everyKeyAt(F.note, i) } as unknown as Annotation,
    shape: { id: "s1", kind: "arrow", x1: 5, y1: 5, x2: 80, y2: 60, look: everyKeyAt(F.shape, i) } as unknown as Shape,
    ref: { id: "r1", axis: "y", value: 5, label: "L", look: everyKeyAt(F.refline, i) } as unknown as RefLine,
    shade: { id: "d1", x1: 0, x2: 50, y1: 0, y2: 50, fill: "#336699", opacity: withNaN(F.shade_opacity)[i] } as unknown as RegionShade,
  });

  it.each([0, 1, 2, 3, 4])("the plot draws every object damaged in way %i", (i) => {
    const o = raw(i);
    const { ctx, u } = stub();
    const layout = annotationLayout(u, o.note, "12px sans-serif")!;
    expect(() => drawNoteBody(ctx, o.note, layout, { font: "12px sans-serif", ink: "#000", frameInk: "#000", paper: "#fff" })).not.toThrow();
    expect(layout.rot).toBeUndefined();
    expect(() => drawOneShape(ctx, o.shape.kind, { x1: 1, y1: 1, x2: 50, y2: 50 }, shapeDrawStyle(o.shape, "#000"))).not.toThrow();
    expect(() => (refLinePlugin([o.ref], "#888").hooks.draw as (u: uPlot) => void)(u)).not.toThrow();
    expect(() => drawRegionShades(u, [o.shade])).not.toThrow();
  });

  describe("the popup and the wire", () => {
    beforeEach(() => { useFigureDialog.setState({ open: null }); });
    it.each([0, 1, 2, 3, 4])("each popup opens on an object damaged in way %i, and the request holds none of it", (i) => {
      const o = raw(i);
      useApp.setState({ annotations: [o.note], shapes: [o.shape], refLines: [o.ref], regionShades: [o.shade], history: [], future: [] });
      for (const [kind, name] of [["note", "Note"], ["shape", "Shape"], ["refLine", "Reference line"], ["regionShade", "Shaded region"]] as const) {
        const id = { note: "n1", shape: "s1", refLine: "r1", regionShade: "d1" }[kind];
        openFigureDialog({ kind, id } as never);
        const { unmount } = render(<FigureDialogs />);
        expect(screen.getByRole("dialog", { name })).toBeInTheDocument();
        screen.getByRole("button", { name: "Apply" }).click();
        unmount();
        useFigureDialog.setState({ open: null });
      }
      expect(useApp.getState().history).toHaveLength(0); // an untouched popup writes nothing
      const ov = viewOverrides(useApp.getState())!;
      const a = ov.annotations![0] as Record<string, unknown>;
      for (const w of Object.values(F.wire_keys.note)) expect(a).not.toHaveProperty(w);
      const s = ov.shapes![0] as Record<string, unknown>;
      for (const w of Object.values(F.wire_keys.shape)) expect(s).not.toHaveProperty(w);
      const r = ov.ref_lines![0] as Record<string, unknown>;
      for (const w of Object.values(F.wire_keys.refline)) expect(r).not.toHaveProperty(w);
      expect(ov.region_shades![0]).not.toHaveProperty("opacity");
      expect(a.frame).toEqual({ pad: 4 }); // no line width from a damaged bw
    });
  });
});
