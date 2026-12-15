// Notes and shapes on a statistics plot: the data map (`statNoteFrame`), the slot pins (`lib/statNotePin`) and the export request
// (`statNoteWire`, pinned by `tests/fixtures/wire/stat_notes.json`, which tests/test_stat_notes_export.py draws).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { statAxisView, type StatAxisFields } from "../../lib/statAxisView";
import { FIGURE_MARK_PREFIX, FIGURE_NOTE_PREFIX } from "../../lib/originDataMarks";
import { BLANK_TITLE } from "../../lib/sharedAxisTitle";
import { FIGURE_MARK_ID, FIGURE_NOTE_ID, noteConvRaw, pinAt, pinShift, placeOnAxis, readPin, shapeConvRaw, shiftNote, shiftShape, unshiftAll } from "../../lib/statNotePin";
import type { Annotation, Shape } from "../../lib/types";
import { hasFrame, noteFrame, noteSizePx } from "./statNoteFrame";
import { statNoteExport } from "./statNoteWire";
import { draw, type StatDrawData, type StatPainted } from "./statRender";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/stat_notes.json"), "utf-8")) as {
  labels: string[];
  store: { annotations: Annotation[]; shapes: Shape[] };
  wire: { annotations: object[]; shapes: object[] };
};

const NEUTRAL: StatAxisFields = {
  xLim: null, yLim: null, xScale: "linear", yScale: "linear", xStep: null, yStep: null, xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 },
  xReversed: false, xAxisLabel: "", yAxisLabel: "", axisLabelStyles: {}, showAxisBox: true,
};
const box = (label: string, q: [number, number, number], lo: number, hi: number) =>
  ({ label, q1: q[0], median: q[1], q3: q[2], iqr: q[2] - q[0], whislo: lo, whishi: hi, mean: q[1], n: 9, fliers: [] });
const BOX: StatDrawData = { mode: "box", boxes: [box("a", [3, 5, 7], 1, 9), box("b", [4, 6, 8], 2, 10)], valueLabel: "value", groupLabel: "group" };

/** Paint on a canvas that records nothing and read back what the painters laid out. */
function paint(data: StatDrawData): StatPainted {
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: 6 * s.length }) : () => {}),
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  const canvas = { getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement;
  return draw(canvas, { clientWidth: 600, clientHeight: 400, dataset: {} } as unknown as HTMLElement, data)!;
}

describe("the map from data units to the painted plot", () => {
  it("stands a category slot k at its own slot and 0.5 and N + 0.5 at the frame's edges", () => {
    const f = noteFrame(BOX, paint(BOX));
    if (!hasFrame(f)) throw new Error("no frame");
    expect(f.keys).toEqual(["label:a", "label:b"]);
    expect(f.xPx(0.5)).toBeCloseTo(f.rect.x, 6);
    expect(f.xPx(2.5)).toBeCloseTo(f.rect.x + f.rect.w, 6);
    expect(f.xPx(1)).toBeCloseTo(f.rect.x + f.rect.w * 0.25, 6);
    expect(f.xVal(f.xPx(1.7))).toBeCloseTo(1.7, 9);
    expect(f.yVal(f.yPx(6.25))).toBeCloseTo(6.25, 9);
  });

  it("follows a typed range and a log axis through the DRAWN domain", () => {
    const ranged = { ...BOX, axes: statAxisView({ ...NEUTRAL, yLim: [0, 20] }, "box") };
    const f = noteFrame(ranged, paint(ranged));
    if (!hasFrame(f)) throw new Error("no frame");
    expect(f.yPx(0)).toBeCloseTo(f.rect.y + f.rect.h, 6);
    expect(f.yPx(20)).toBeCloseTo(f.rect.y, 6);
    const logged = { ...BOX, axes: statAxisView({ ...NEUTRAL, yScale: "log", yLim: [1, 100] }, "box") };
    const g = noteFrame(logged, paint(logged));
    if (!hasFrame(g)) throw new Error("no frame");
    expect(g.yLog).toBe(true);
    expect(g.yPx(10)).toBeCloseTo(g.rect.y + g.rect.h / 2, 6); // a decade up is half way over two decades
    expect(g.yVal(g.rect.y + g.rect.h / 2)).toBeCloseTo(10, 6);
  });

  it("has no map for a plot type the layer does not draw on, and says why", () => {
    const rid = { mode: "ridgeline" } as unknown as StatDrawData;
    const f = noteFrame(rid, { rect: { x: 0, y: 0, w: 10, h: 10 }, w: 10, h: 10, axes: { y: { domain: [0, 1], ticks: [], reversed: false } } });
    expect(hasFrame(f)).toBe(false);
    expect((f as { why: string }).why).toMatch(/ridgeline/);
  });
});

describe("a category slot keeps its notes", () => {
  it("adopts the notes and shapes an Origin page apply creates, by the apply's own id prefixes", () => {
    expect(FIGURE_NOTE_ID).toBe(FIGURE_NOTE_PREFIX);
    expect(FIGURE_MARK_ID).toBe(FIGURE_MARK_PREFIX);
  });

  const keys = ["label:a", "label:b", "label:c"];
  const note = (x: number, pin?: string): Annotation => ({ id: "n", x, y: 1, text: "t", ...(pin ? { look: { pin } } : {}) });

  it("reads and writes a pin, one string", () => {
    expect(pinAt(2.3, keys)).toBe("2|label:b");
    expect(pinAt(9, keys)).toBe("3|label:c"); // past the axis: the last slot
    expect(readPin({ pin: "2|label:b" })).toEqual({ at: 2, key: "label:b" });
    expect(readPin({ pin: "nonsense" })).toBeNull();
  });

  it("carries a note with its slot when the axis changes, and does not draw it over another one", () => {
    const n = note(2.2, "2|label:b");
    expect(pinShift(n, keys)).toBe(0);
    expect(pinShift(n, ["label:b", "label:a"])).toBe(-1); // b moved to the first slot: the note moves with it
    expect(pinShift(n, ["label:a", "label:c"])).toBeNull(); // b is gone
    const out = placeOnAxis([n, note(1, "1|label:a")], ["label:a", "label:c"], shiftNote);
    expect(out.drawn.map((a) => a.x)).toEqual([1]);
    expect(out.hidden).toBe(1);
  });

  it("leaves a fixed note alone, and hides an unpinned one that is not the page's", () => {
    expect(pinShift(note(0.6, "0|-"), ["label:z"])).toBe(0);
    expect(placeOnAxis([note(1)], keys, shiftNote)).toEqual({ drawn: [], hidden: 1 });
    expect(placeOnAxis([{ ...note(0.3, undefined), anchor: "page" }], keys, shiftNote).drawn).toHaveLength(1);
  });

  it("keeps a note centred on the axis at the middle when a level is hidden or added", () => {
    const centred = note(2, "0|mid:3"); // centred on the middle of a three-slot axis (x = 2)
    expect(pinShift(centred, ["a", "b", "c"])).toBe(0);
    const two = placeOnAxis([centred], ["a", "b"], shiftNote).drawn[0]!;
    expect(two.x).toBe(1.5); // the middle of 0.5 .. 2.5 is 1.5
    expect(placeOnAxis([centred], ["a", "b", "c", "d", "e"], shiftNote).drawn[0]!.x).toBe(3); // the middle of 0.5 .. 5.5
    expect(placeOnAxis([note(0.6, "0|-")], ["a", "b"], shiftNote).drawn[0]!.x).toBe(0.6); // a panel letter stays put
  });

  it("moves a path's points with its slot", () => {
    const path: Shape = { id: "p", kind: "polyline", x1: 1, y1: 2, x2: 3, y2: 4, pts: [[1, 2], [2, 3], [3, 4]] };
    const moved = shiftShape(path, 1);
    expect([moved.x1, moved.x2, moved.pts]).toEqual([2, 4, [[2, 2], [3, 3], [4, 4]]]);
  });

  it("draws everything where it stands on a numeric axis (no slots)", () => {
    expect(placeOnAxis([note(1), note(7, "9|label:gone")], null, shiftNote).drawn).toHaveLength(2);
  });
});

describe("the export request", () => {
  it("is the wire fixture: pinned notes in slot units, the gone and unpinned left out, the domains of the axes attached", () => {
    const out = statNoteExport(BOX, FIX.store.annotations, FIX.store.shapes, undefined);
    expect(out?.notes).toEqual(FIX.wire);
    expect(out?.axes.y.domain).toBeDefined();
    expect(out?.axes.y.domain?.[0]).toBeLessThanOrEqual(1);
  });

  it("counts a bar figure's slots from 0", () => {
    const bar: StatDrawData = {
      mode: "bar", valueLabel: "v", groupLabel: "g", stacked: false,
      data: { groups: [{ label: "a", series: [{ mean: 1, sem: 0, n: 3, sd: 0, ci95: 0 }] }, { label: "b", series: [{ mean: 3, sem: 0, n: 3, sd: 0, ci95: 0 }] }], seriesLabels: ["m1"] },
    } as unknown as StatDrawData;
    const out = statNoteExport(bar, [{ id: "n", x: 2, y: 1, text: "t", corner: true, look: { pin: "2|label:b" } }], [], undefined);
    expect((out?.notes.annotations[0] as { x: number }).x).toBe(1);
  });

  it("sends nothing for a plot nobody wrote on, and a page panel's own objects as they are", () => {
    expect(statNoteExport(BOX, [], [], undefined)).toBeNull();
    const own = [{ id: "figann-1", x: 1.2, y: 2, text: "p", corner: true } as Annotation];
    expect(statNoteExport(BOX, own, [], undefined)).toBeNull(); // unpinned in a window: not drawn
    expect((statNoteExport(BOX, own, [], undefined, true)?.notes.annotations[0] as { x: number }).x).toBe(1.2);
  });

  it("sends an imported note's size as its fixed ratio to the plot's tick size, a size the user set as a share of the plot", () => {
    const out = statNoteExport(BOX, [{ id: "n", x: 1, y: 2, text: "t", corner: true, look: { pt: 20, fw: 500, tk: 32, pin: "1|label:a" } }], [], undefined);
    expect((out?.notes.annotations[0] as { size_tick: number }).size_tick).toBeCloseTo(20 / 32, 9);
    const own = statNoteExport(BOX, [{ id: "n", x: 1, y: 2, text: "t", corner: true, size: 20, look: { pt: 20, fw: 500, tk: 32, pin: "1|label:a" } }], [], undefined);
    expect((own?.notes.annotations[0] as { size_frac: number }).size_frac).toBeGreaterThan(0.03);
    expect(own?.notes.annotations[0]).not.toHaveProperty("size_tick");
  });

  it("sizes an imported note against the page's tick size: its ratio at this plot's tick size (F-1210)", () => {
    const a: Annotation = { id: "n", x: 1, y: 2, text: "A", corner: true, look: { pt: 22, tk: 28, pin: "1|label:a" } };
    expect(noteSizePx(a, 14)).toBeCloseTo((22 / 28) * 14, 9);
    expect(noteSizePx({ ...a, size: 18 }, 14)).toBeUndefined(); // a size the user set wins
    expect(noteSizePx({ look: { pt: 22 } }, 14)).toBeUndefined(); // not an Origin note: the plot's own size
    expect(noteSizePx({ look: { pt: 22, tp: 26 } }, 14)).toBeCloseTo((22 / (26 * 0.9)) * 14, 9); // saved before `tk`: the title's x 0.9
    expect(noteSizePx({ look: { pt: 100, tk: 10 } }, 14)).toBeCloseTo(14 * 2.5, 9); // clamped
    const out = statNoteExport(BOX, [a], [], undefined);
    expect((out?.notes.annotations[0] as { size_tick: number }).size_tick).toBeCloseTo(22 / 28, 9);
  });

  it("carries a note's formatted parts to the export", () => {
    const a: Annotation = { id: "n", x: 1, y: 2, text: "AB", corner: true, look: { pin: "1|label:a", rich: "<u>A</u>B" } };
    const out = statNoteExport(BOX, [a], [], undefined);
    expect((out?.notes.annotations[0] as { rich: string }).rich).toBe("<u>A</u>B");
  });
});

describe("a typed axis title stays blank, and a conversion is in stored units", () => {
  /** The text a plot draws, on a canvas that records `fillText`. */
  const drawnText = (data: StatDrawData): string[] => {
    const texts: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (x: string) => ({ width: 6 * x.length }) : k === "fillText" ? (x: string) => void texts.push(x) : () => {}),
      set: (t, k: string, v) => { t[k] = v; return true; },
    });
    draw({ getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement, { clientWidth: 600, clientHeight: 400, dataset: {} } as unknown as HTMLElement, data);
    return texts;
  };
  const fields = (xAxisLabel: string): StatAxisFields => ({
    xLim: null, yLim: null, xScale: "linear", yScale: "linear", xStep: null, yStep: null, xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 },
    xReversed: false, xAxisLabel, yAxisLabel: "", axisLabelStyles: {}, showAxisBox: true,
  });

  it("draws no group caption where the page proves the title hidden (the text box under the axis is its title), and still one where it does not", () => {
    expect(statAxisView(fields(BLANK_TITLE), "box")?.x.blank).toBe(true);
    expect(drawnText({ ...BOX, axes: statAxisView(fields(BLANK_TITLE), "box") })).not.toContain("group");
    expect(drawnText({ ...BOX, axes: statAxisView(fields("Typed"), "box") })).toContain("Typed");
    expect(drawnText(BOX)).toContain("group");
  });

  it("converts a note's pin to data in the units it is stored in (its slot has moved by 1)", () => {
    const conv = { toPage: { x: 0.3, y: 0.4 }, toData: { x: 3.2, y: 7 } };
    expect(noteConvRaw(conv, 1).toData).toEqual({ x: 2.2, y: 7 });
    expect(noteConvRaw(conv, 0)).toBe(conv);
    const sc = { toPage: {}, toData: { x1: 2, y1: 1, x2: 3, y2: 1, pts: [[2, 1], [3, 1]] as [number, number][] } };
    expect(shapeConvRaw(sc, 1).toData).toMatchObject({ x1: 1, x2: 2, pts: [[1, 1], [2, 1]] });
    expect(unshiftAll({ x1: 3, y1: 1, pts: [[3, 1]] as [number, number][] }, 1)).toEqual({ x1: 2, y1: 1, pts: [[2, 1]] });
  });
});
