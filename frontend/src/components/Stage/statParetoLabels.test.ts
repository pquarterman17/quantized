// The Pareto's category names on screen: names that fit draw as they always did (upright, caption 16 px under the
// names), a crowded axis turns them and keeps every step-th with the caption saying so, and the table keeps its own
// header. Painted through the real `draw` onto a recording context. Export twin: `tests/test_label_step.py`.
import { describe, expect, it } from "vitest";

import { paretoSeries } from "../../lib/statPareto";
import { draw, plotRect } from "./statRender";
import type { ParetoDraw } from "./statRenderPareto";

function make(n: number, table = false): ParetoDraw {
  const names = Array.from({ length: n }, (_, i) => `C${String(i + 1).padStart(2, "0")}`);
  const labels = names.flatMap((nm, i) => Array.from({ length: Math.max(1, 60 - i) }, () => nm));
  return { mode: "pareto", series: paretoSeries(labels, null), rows: { labels, values: null }, leftOut: 0, table, valueLabel: "Count", groupLabel: "cat" };
}

interface Text { t: string; x: number; y: number; rot: number }
function paint(d: ParetoDraw, w: number, h = 400): Text[] {
  const texts: Text[] = [];
  let origin = [0, 0];
  let rot = 0;
  const stack: { origin: number[]; rot: number }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "save") return () => stack.push({ origin, rot });
      if (k === "restore") return () => { ({ origin, rot } = stack.pop() ?? { origin: [0, 0], rot: 0 }); };
      if (k === "translate") return (x: number, y: number) => { origin = [origin[0] + x, origin[1] + y]; };
      if (k === "rotate") return (a: number) => { rot += a; };
      if (k === "fillText") return (t: string, x: number, y: number) => texts.push({ t, x: origin[0] + x, y: origin[1] + y, rot });
      return () => ({ width: 10 });
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: w, clientHeight: h } as HTMLElement, d);
  return texts;
}
const names = (ts: Text[]) => ts.filter((t) => /^C\d\d/.test(t.t));

describe("Pareto category names on screen", () => {
  it("draws names that fit upright and whole, with the plain caption, as before", () => {
    const d = make(5);
    const ts = paint(d, 600);
    const rect = plotRect(600, 400, d);
    expect(names(ts).map((t) => t.t)).toEqual(["C01", "C02", "C03", "C04", "C05"]);
    expect(names(ts).every((t) => t.rot === 0 && t.y === rect.y + rect.h + 6)).toBe(true);
    const cap = ts.find((t) => t.t === "cat")!;
    expect(cap.y).toBe(rect.y + rect.h + 24); // 6 under the plot, the 13 px name line, 5 more (12 px ticks at 600 px)
    expect(rect.h).toBe(400 - 20 - 51); // the numeric bottom margin of 12 px ticks and 15 px titles (item 52)
  });
  it("turns crowded names and keeps every step-th, saying so in the caption", () => {
    const d = make(30);
    const ts = paint(d, 300);
    const shown = names(ts);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(30); // thinned
    expect(shown.map((t) => t.t)[0]).toBe("C01");
    expect(shown.every((t) => Math.abs(t.rot) > 0)).toBe(true);
    expect(ts.some((t) => /^cat · 1 in \d+ labels shown$/.test(t.t))).toBe(true);
    const rect = plotRect(300, 400, d);
    expect(rect.h).toBeLessThan(400 - 20 - 48); // the turned names took room from the plot
  });
  it("keeps the table's own header when the table is on", () => {
    const ts = paint(make(5, true), 600);
    expect(names(ts).every((t) => t.rot === 0)).toBe(true);
    expect(ts.some((t) => t.t === "cat")).toBe(true);
  });
});

describe("the shared category axis (bar, box, violin, strip) thins too", () => {
  it("never thins upright labels, nor turned ones that clear each other", async () => {
    const { categoryAxisLayout } = await import("./statRenderAxes");
    const lab = Array.from({ length: 40 }, (_, i) => `group ${i}`);
    expect(categoryAxisLayout(lab, { rotation: 90 }, undefined, 14).step).toBe(1);
    expect(categoryAxisLayout(lab, { rotation: 90 }, undefined, 5).step).toBe(3); // ceil(11 / 5)
    expect(categoryAxisLayout(lab, { rotation: 45 }, undefined, 10).step).toBe(2); // ceil(11 * sqrt2 / 10)
    expect(categoryAxisLayout(lab, {}, undefined, 5).step).toBe(1); // no style: drawn as given, never thinned
    expect(categoryAxisLayout(lab, { rotation: 90 }).step).toBe(1); // no pitch known
  });
});
