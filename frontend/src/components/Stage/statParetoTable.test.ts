// The Pareto table's header (#1414): a name wider than its column is broken at its words, then drawn smaller, then
// turned, and is never cut to an ellipsis; the rows and the caption move down with the header so nothing overlaps and
// everything stays on the canvas. Painted through the real `draw` onto a recording context. Export twin:
// `tests/test_stat_pareto_table_header.py`.
import { describe, expect, it } from "vitest";

import { paretoSeries } from "../../lib/statPareto";
import { draw, plotRect } from "./statRender";
import type { ParetoDraw } from "./statRenderPareto";
import { paretoTableHead } from "./statParetoTable";

const NAMES = ["Solder bridge", "Insufficient flux", "Cold joint", "Component misaligned", "Missing component", "Tombstoning defect", "Lifted pad"];

function make(names: string[], table = true): ParetoDraw {
  const labels = names.flatMap((nm, i) => Array.from({ length: names.length + 3 - i }, () => nm));
  return { mode: "pareto", series: paretoSeries(labels, null), rows: { labels, values: null }, leftOut: 0, table, valueLabel: "Count", groupLabel: "Defect" };
}

interface Text { t: string; x: number; y: number; rot: number; size: number }
function paint(d: ParetoDraw, w: number, h: number): Text[] {
  const texts: Text[] = [];
  let origin = [0, 0];
  let rot = 0;
  let size = 0;
  const stack: { origin: number[]; rot: number }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "save") return () => stack.push({ origin, rot });
      if (k === "restore") return () => { ({ origin, rot } = stack.pop() ?? { origin: [0, 0], rot: 0 }); };
      if (k === "translate") return (x: number, y: number) => { origin = [origin[0] + x, origin[1] + y]; };
      if (k === "rotate") return (a: number) => { rot += a; };
      if (k === "fillText") return (t: string, x: number, y: number) => texts.push({ t, x: origin[0] + x, y: origin[1] + y, rot, size });
      return () => ({ width: 10 });
    },
    set: (_t, k: string, v: unknown) => { if (k === "font") size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(String(v))?.[1] ?? "0"); return true; },
  }) as unknown as CanvasRenderingContext2D;
  draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: w, clientHeight: h } as HTMLElement, d);
  return texts;
}

describe("the Pareto table header", () => {
  it("breaks names at their words instead of cutting them", () => {
    const d = make(NAMES);
    const ts = paint(d, 1000, 700);
    expect(ts.some((t) => t.t.includes("…"))).toBe(false);
    for (const n of NAMES) {
      const words = n.split(" ");
      for (const w of words) expect(ts.some((t) => t.t === w || n.includes(t.t)), `${w} of ${n}`).toBe(true);
    }
    // "Component" and "misaligned" are two lines of one column
    const a = ts.find((t) => t.t === "Component")!, b = ts.find((t) => t.t === "misaligned")!;
    expect(Math.abs(a.x - b.x)).toBeLessThan(1);
    expect(b.y).toBeGreaterThan(a.y);
  });

  it("keeps the rows under the header and the caption on the canvas", () => {
    const d = make(NAMES);
    const ts = paint(d, 1000, 700);
    const rect = plotRect(1000, 700, d);
    const lastName = Math.max(...ts.filter((t) => ["misaligned", "component", "defect", "flux"].includes(t.t)).map((t) => t.y));
    const count = ts.find((t) => t.t === "Count" && t.rot === 0)!;
    expect(count.y).toBeGreaterThan(lastName + 9); // the first row starts below the last header line
    const caption = ts.find((t) => t.t === "Defect" && t.x > rect.x)!;
    expect(caption.y + 15).toBeLessThanOrEqual(700); // the caption is inside the canvas
  });

  it("turns names that no word break can fit, none cut, none dropped", () => {
    const long = Array.from({ length: 9 }, (_, i) => `Electromigration${i}`);
    const d = make(long);
    const ts = paint(d, 500, 600);
    for (const n of long) expect(ts.some((t) => t.t === n && Math.abs(t.rot) > 0), n).toBe(true);
    expect(ts.some((t) => t.t.includes("…"))).toBe(false);
  });

  it("is a plain single row for names that fit (the old layout)", () => {
    const head = paretoTableHead(["a", "b", "c"], 100, 10, 14);
    expect(head).toMatchObject({ rotation: 0, scale: 1, depth: 14 });
    expect(head.lines).toEqual([["a"], ["b"], ["c"]]);
  });

  it("reserves the room the wrapped header needs, so the plot gives it up", () => {
    const wide = plotRect(1000, 700, make(NAMES));
    const short = plotRect(1000, 700, make(["a", "b", "c", "d", "e", "f", "g"]));
    expect(wide.h).toBeLessThan(short.h);
  });
});
