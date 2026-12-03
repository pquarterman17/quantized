import { describe, expect, it } from "vitest";
import wire from "../../../../tests/fixtures/wire/stat_page_marks.json";
import { statAxisSeed } from "../../lib/originStatAxes";
import { sanitizeStatPicks } from "../../lib/plotviewSanitize";
import { cleanDist2Extra, mergeDist2Extra } from "../../lib/statDist2Extra";
import type { DataStruct, Dataset } from "../../lib/types";
import { drawPageMarks, starFraction } from "./statDrawPageMarks";
import { withLiveText } from "./statLiveText";
import { OVERPRINT_NOTE, pageLegend, pageMarksWire, starsNoteOf, starsOf } from "./statPageMarks";
import type { StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";

const LETTERS = ["B", "C", "D", "E", "F", "G"];
const COM = Object.fromEntries(LETTERS.map((l, i) => [l, ["1", "1", "2", "2", "3", "3"][i]]));
const RULE = { labelRow: "comments" as const, groupRow: "comments" as const, legendLabels: ["5 m", "15 m"] };
const NOTES = [{ x: 1.5, y: 3.4, text: "***", anchor: "bc" as const }, { x: 4.01, y: -0.4, text: "*", anchor: "tc" as const }];
const STARS = { ds: "d1", chs: [0, 1, 2, 3, 4, 5], notes: NOTES };

function dataset(comments: Record<string, string> = COM): DataStruct {
  return { time: [0, 1], values: LETTERS.map(() => [1, 2]), labels: LETTERS, units: LETTERS.map(() => ""),
    metadata: { origin_column_names: LETTERS, column_comments: comments } } as unknown as DataStruct;
}
const axes = (chans: number[], n: Record<number, number> = {}) =>
  ({ flat: { slots: chans.map((c) => ({ key: `ch:${c}`, n: n[c] ?? 5, label: String(c), group: 0 })) } }) as unknown as LevelAxes;
const box = (count: number, extra: object = {}) =>
  ({ mode: "box", boxes: Array.from({ length: count }, (_, i) => ({ label: `c${i}` })), valueLabel: "v", groupLabel: "channel", ...extra }) as unknown as StatDrawData;
type Marked = StatDrawData & { pageMarks?: { legend: { label: string; level: number }[] | null; stars: unknown[]; note: string | null; slots: number }; comparisons?: unknown };
const run = (chans: number[], live: object = { ...RULE, stars: STARS }, d = dataset(), n: Record<number, number> = {}, id = "d1") =>
  withLiveText(box(chans.filter((c) => (n[c] ?? 5) > 0).length), d, axes(chans, n), live, id) as Marked;

describe("the page's colour legend", () => {
  it("is drawn while every run of equal comments has as many plotted columns as the page has entries", () => {
    expect(run([0, 1, 2, 3, 4, 5]).pageMarks?.legend).toEqual([{ label: "5 m", level: 0 }, { label: "15 m", level: 1 }]);
    expect(run([5, 4, 3, 2, 1, 0]).pageMarks?.legend).not.toBeNull(); // reversed columns: the runs hold
  });
  it("is NOT drawn when a clip lost a column, a run has another length, or the colours are not the page's", () => {
    expect(run([1, 2, 3, 4, 5]).pageMarks?.legend ?? null).toBeNull(); // the first column of one clip dropped
    expect(run([0, 1, 2, 3, 4]).pageMarks?.legend ?? null).toBeNull(); // the last clip's second column dropped
    expect(withLiveText(box(6), dataset(), axes([0, 1, 2, 3, 4, 5]), { ...RULE, legendLabels: ["a", "b", "c"] }, "d1")).not.toHaveProperty("pageMarks");
    expect(run([0, 1, 2, 3, 4, 5], { ...RULE, stars: undefined }, dataset({ ...COM, D: "" })).pageMarks?.legend ?? null).toBeNull(); // a column with no comment
    const pick = withLiveText(box(6, { colorLevels: [0, 0, 0, 0, 0, 0] }), dataset(), axes([0, 1, 2, 3, 4, 5]), RULE, "d1") as Marked;
    expect(pick.pageMarks?.legend ?? null).toBeNull(); // a colour-by pick names other things
  });
  it("keeps colours when an EMPTY column keeps its place, and reads another sheet's own comments", () => {
    const slots = [0, 1, 2, 3, 4, 5].map((c) => ({ key: `ch:${c}`, group: c === 1 ? null : c < 1 ? 0 : c - 1, n: c === 1 ? 0 : 5, label: "" }));
    const d = withLiveText(box(5, { slots }), dataset(), axes([0, 1, 2, 3, 4, 5], { 1: 0 }), RULE, "d1") as Marked;
    expect(d.pageMarks?.legend).toHaveLength(2);
    const other = dataset({ B: "x", C: "x", D: "y", E: "y", F: "z", G: "z" });
    expect(run([0, 1, 2, 3, 4, 5], RULE, other).pageMarks?.legend).toHaveLength(2);
    const three = dataset({ B: "x", C: "x", D: "x", E: "y", F: "y", G: "y" });
    expect(run([0, 1, 2, 3, 4, 5], RULE, three).pageMarks?.legend ?? null).toBeNull(); // runs of 3 against 2 entries
  });
  it("pageLegend needs the places 0..L-1 repeating", () => {
    expect(pageLegend(["a", "b"], [0, 1, 0, 1])).toHaveLength(2);
    expect(pageLegend(["a", "b"], [0, 1, 2, 3])).toBeNull();
    expect(pageLegend(["a", "b"], [])).toBeNull();
    expect(pageLegend(["a", "b"], [0, 1, 0])).toBeNull(); // the LAST run lost a column too
    expect(pageLegend(undefined, [0, 1])).toBeNull();
  });
});

describe("the page's stars are bound to the boxes they were written for", () => {
  it("are drawn on the saved columns in the saved order", () => {
    const d = run([0, 1, 2, 3, 4, 5]);
    expect(d.pageMarks?.stars).toEqual(NOTES);
    expect(d.pageMarks?.note).toBeNull();
    expect(d.pageMarks?.slots).toBe(6);
  });
  it("disappear, with a notice, under another order, another column set, a dropped column or another dataset", () => {
    for (const chans of [[5, 4, 3, 2, 1, 0], [1, 0, 2, 3, 4, 5], [1, 2, 3, 4, 5], [0, 1, 2, 3, 4]]) {
      const d = run(chans);
      expect(d.pageMarks?.stars ?? []).toEqual([]);
      expect(d.pageMarks?.note).toMatch(/^Origin's significance marks are not drawn/);
    }
    const other = run([0, 1, 2, 3, 4, 5], { ...RULE, stars: STARS }, dataset(), {}, "another-sheet");
    expect(other.pageMarks?.stars ?? []).toEqual([]);
    expect(other.pageMarks?.note).toMatch(/another dataset/);
  });
  it("disappear when a column has no data or a hidden empty level moves the slots", () => {
    const hiddenEmpty = run([0, 1, 2, 3, 4, 5], { ...RULE, stars: STARS }, dataset(), { 2: 0 });
    expect(hiddenEmpty.pageMarks?.stars ?? []).toEqual([]); // slot 2 is not on the drawn axis any more
    const slots = [0, 1, 2, 3, 4, 5].map((c) => ({ key: `ch:${c}`, group: c === 2 ? null : c < 2 ? c : c - 1, n: c === 2 ? 0 : 5, label: "" }));
    const shown = withLiveText(box(5, { slots }), dataset(), axes([0, 1, 2, 3, 4, 5], { 2: 0 }), { ...RULE, stars: STARS }, "d1") as Marked;
    expect(shown.pageMarks?.stars ?? []).toEqual([]);
    expect(shown.pageMarks?.note).toMatch(/no data/);
  });
  it("are not drawn under a group-by pick (the slots are not channels), and say so", () => {
    const grouped = { flat: { slots: [{ key: "1", n: 5 }, { key: "2", n: 5 }] } } as unknown as LevelAxes;
    const d = withLiveText(box(2), dataset(), grouped, { ...RULE, stars: STARS }, "d1") as Marked;
    expect(d.pageMarks?.stars ?? []).toEqual([]);
    expect(d.pageMarks?.note).toMatch(/not drawn/);
    expect(starsNoteOf(null, { stars: STARS }, true)).toMatch(/facet/);
    expect(starsNoteOf(null, { stars: STARS, starsHidden: true }, true)).toBeNull();
  });
  it("can be hidden (saved, no notice) and deleted, one cleaned write each", () => {
    const hidden = run([0, 1, 2, 3, 4, 5], { ...RULE, stars: STARS, starsHidden: true });
    expect(hidden.pageMarks?.stars ?? []).toEqual([]);
    expect(hidden.pageMarks?.note ?? null).toBeNull();
    const cur = cleanDist2Extra({ stars: STARS, starsHidden: true, ...RULE });
    expect(mergeDist2Extra(cur, { starsHidden: undefined })?.stars).toEqual(STARS); // shown again
    const gone = mergeDist2Extra(cur, { stars: undefined, starsHidden: undefined });
    expect(gone?.stars).toBeUndefined();
    expect(gone?.starsHidden).toBeUndefined(); // a hide switch with nothing to hide is dropped
    expect(gone?.legendLabels).toEqual(["5 m", "15 m"]); // the legend stays
  });
  it("lose to the stage's own comparisons, which say so; both are never drawn together", () => {
    const d = run([0, 1, 2, 3, 4, 5]);
    const cmp = { ...d, comparisons: { note: "n", brackets: [{ a: 0, b: 1, y: 5, label: "*" }], letters: [], tick: 0.1, top: 6 } } as never;
    expect(starsOf(cmp)).toEqual([]);
    expect(starsNoteOf(cmp, {}, false)).toBe(OVERPRINT_NOTE);
    expect(pageMarksWire(cmp).page_stars).toBeUndefined();
    expect(pageMarksWire(cmp).color_legend).toEqual(["5 m", "15 m"]); // the legend is not a significance mark
    const empty = { ...d, comparisons: { note: "n", brackets: [], letters: [], tick: 0, top: NaN } } as never;
    expect(starsOf(empty)).toEqual(NOTES);
  });
  it("go on the export request exactly as drawn", () => {
    const w = pageMarksWire(run([0, 1, 2, 3, 4, 5]));
    expect(w).toEqual({ color_legend: ["5 m", "15 m"], page_stars: NOTES });
    expect(pageMarksWire(run([5, 4, 3, 2, 1, 0], { ...RULE, stars: STARS }))).toEqual({ color_legend: ["5 m", "15 m"] });
    expect(pageMarksWire(null)).toEqual({});
  });
});

describe("the painter", () => {
  function spy() {
    const calls: { text: string; x: number; y: number; base: string }[] = [];
    const ctx = {
      save() {}, restore() {}, fillRect() {}, strokeRect() {}, measureText: () => ({ width: 20 }),
      textAlign: "", textBaseline: "", font: "", fillStyle: "", strokeStyle: "", lineWidth: 1,
      fillText(text: string, x: number, y: number) { calls.push({ text, x, y, base: this.textBaseline }); },
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
  }
  const rect = { x: 100, y: 20, w: 600, h: 300 };
  const vy = (v: number) => 320 - ((v + 1) / 12) * 300; // domain -1 .. 11
  it.each(wire.cases)("puts a star at x $x of $n boxes at fraction $fraction of the plot", (c) => {
    expect(starFraction(c.x, c.n)).toBeCloseTo(c.fraction, 12);
  });
  it("draws each star at its position with the baseline its anchor names, and the legend rows", () => {
    const { ctx, calls } = spy();
    const d = run([0, 1, 2, 3, 4, 5]) as never;
    drawPageMarks(ctx, rect, d, vy, [-1, 11], "#000");
    const stars = calls.filter((c) => c.text.includes("*"));
    expect(stars).toHaveLength(2);
    expect(stars[0]).toMatchObject({ text: "***", base: "bottom", x: 100 + ((1.5 - 0.5) / 6) * 600, y: vy(3.4) });
    expect(stars[1]).toMatchObject({ text: "*", base: "top", x: 100 + ((4.01 - 0.5) / 6) * 600, y: vy(-0.4) });
    expect(calls.filter((c) => !c.text.includes("*")).map((c) => c.text)).toEqual(["5 m", "15 m"]);
  });
  it("skips a star outside the drawn value axis, and the legend when the plot's legend is off, and every star while comparisons are on", () => {
    const { ctx, calls } = spy();
    drawPageMarks(ctx, rect, run([0, 1, 2, 3, 4, 5]) as never, vy, [0, 3], "#000");
    expect(calls.filter((c) => c.text.includes("*"))).toHaveLength(0); // y 3.4 and -0.4 are both outside 0..3
    const off = spy();
    drawPageMarks(off.ctx, rect, { ...run([0, 1, 2, 3, 4, 5]), showLegend: false } as never, vy, [-1, 11], "#000");
    expect(off.calls.map((c) => c.text)).toEqual(["***", "*"]);
    const on = spy();
    const cmp = { ...run([0, 1, 2, 3, 4, 5]), comparisons: { note: "", brackets: [], letters: [{ slot: 0, y: 2, text: "a" }], tick: 0, top: 3 } } as never;
    drawPageMarks(on.ctx, rect, cmp, vy, [-1, 11], "#000");
    expect(on.calls.filter((c) => c.text.includes("*"))).toHaveLength(0);
  });
});

describe("the page's seed and its saved form", () => {
  const ds = { id: "d1", name: "Book1", data: dataset() } as unknown as Dataset;
  const fig = (o: object = {}) => ({
    x_title: "", y_title: "", y_from: -1, y_to: 11, y_log: false, stat_group_row: "comments", stat_boxes_at_k: true, legend_labels: ["5 m", "15 m"],
    curves: LETTERS.map((y) => ({ book: "Book1", x: "", y, plotType: "box" })),
    annotation_marks: [...NOTES, { text: "p = 0.01", x: 2, y: 2, anchor: "bc" }, { text: "***", x: 2, y: 2 }], ...o,
  }) as never;
  it("carries the legend entries, and the stars with the dataset and the channel of every box, on a proven page", () => {
    const e = statAxisSeed(fig(), "box", undefined, ds).dist2Extra;
    expect(e).toMatchObject({ legendLabels: ["5 m", "15 m"], stars: { ds: "d1", chs: [0, 1, 2, 3, 4, 5], notes: NOTES } }); // other text and an anchorless note stay listed
  });
  it("refuses stars without the position proof, with a curve off the dataset, or two curves on one column", () => {
    expect(statAxisSeed(fig({ stat_boxes_at_k: undefined }), "box", undefined, ds).dist2Extra?.stars).toBeUndefined();
    const bad = fig({ curves: [{ book: "Book1", x: "", y: "Z", plotType: "box" }, { book: "Book1", x: "", y: "B", plotType: "box" }] });
    expect(statAxisSeed(bad, "box", undefined, ds).dist2Extra?.stars).toBeUndefined();
    const twice = fig({ curves: [{ book: "Book1", x: "", y: "B", plotType: "box" }, { book: "Book1", x: "", y: "B", plotType: "box" }] });
    expect(statAxisSeed(twice, "box", undefined, ds).dist2Extra?.stars).toBeUndefined();
    expect(statAxisSeed(fig({ stat_group_row: undefined }), "box", undefined, ds).dist2Extra?.legendLabels).toBeUndefined();
    expect(statAxisSeed(fig(), "histogram", undefined, ds).dist2Extra?.stars).toBeUndefined();
    expect(statAxisSeed(fig(), "box", undefined).dist2Extra?.stars).toBeUndefined(); // no dataset: no binding
  });
  it("survives a save and reopen and is cleaned strictly (position, text, anchor, size)", () => {
    const picks = { mode: "box" as const, dist2Extra: { ...RULE, stars: STARS } };
    const back = cleanDist2Extra(sanitizeStatPicks(JSON.parse(JSON.stringify(picks))).dist2Extra);
    expect(back.stars).toEqual(STARS);
    expect(back.legendLabels).toEqual(["5 m", "15 m"]);
    const junk = (n: object) => cleanDist2Extra({ stars: { ...STARS, notes: [n] } }).stars;
    expect(junk({ ...NOTES[0], x: 7.2 })).toBeUndefined(); // off the box axis (6 boxes: 0.5 .. 6.5)
    expect(junk({ ...NOTES[0], text: "hello" })).toBeUndefined();
    expect(junk({ ...NOTES[0], anchor: "cc" })).toBeUndefined();
    expect(junk({ ...NOTES[0], y: NaN })).toBeUndefined();
    expect(cleanDist2Extra({ stars: { ...STARS, ds: "" } }).stars).toBeUndefined();
    expect(cleanDist2Extra({ stars: { ...STARS, chs: [0] } }).stars).toBeUndefined();
    expect(cleanDist2Extra({ stars: { ...STARS, chs: Array.from({ length: 201 }, (_, i) => i) } }).stars).toBeUndefined();
    expect(cleanDist2Extra({ legendLabels: ["only one"] }).legendLabels).toBeUndefined();
    expect(cleanDist2Extra({ legendLabels: ["a", ""] }).legendLabels).toBeUndefined();
    expect(cleanDist2Extra({ starsHidden: true }).starsHidden).toBeUndefined(); // nothing to hide
  });
});

describe("the sheet's X column among the page's boxes", () => {
  const ds = { id: "d1", name: "Book1", data: { time: [1], values: [[1, 2]], labels: ["B", "C"], units: ["", ""], metadata: { origin_column_names: ["B", "C"], x_column_name: "A" } } } as unknown as Dataset;
  const fig = (ys: string[], o: object = {}) => ({
    x_title: "", y_title: "", y_from: 0, y_to: 1, y_log: false, curves: ys.map((y) => ({ book: "Book1", x: "", y, plotType: "box" })), ...o,
  }) as never;
  it("is seeded as the X column's place in the curve order, and binds a star to channel -1", () => {
    expect(statAxisSeed(fig(["A", "B", "C"]), "box", undefined, ds).dist2Extra?.xBoxAt).toBe(0);
    expect(statAxisSeed(fig(["B", "A", "C"]), "box", undefined, ds).dist2Extra?.xBoxAt).toBe(1);
    const e = statAxisSeed(fig(["A", "B", "C"], { stat_boxes_at_k: true, annotation_marks: [{ text: "***", x: 1.5, y: 2, anchor: "bc" }] }), "box", undefined, ds).dist2Extra;
    expect(e?.stars?.chs).toEqual([-1, 0, 1]);
  });
  it("is not seeded for another kind, a missing column, a repeated column or another X", () => {
    expect(statAxisSeed(fig(["A", "B", "C"]), "histogram", undefined, ds).dist2Extra?.xBoxAt).toBeUndefined();
    expect(statAxisSeed(fig(["A", "B", "Z"]), "box", undefined, ds).dist2Extra?.xBoxAt).toBeUndefined();
    expect(statAxisSeed(fig(["A", "A", "B"]), "box", undefined, ds).dist2Extra?.xBoxAt).toBeUndefined();
    expect(statAxisSeed(fig(["B", "C"]), "box", undefined, ds).dist2Extra?.xBoxAt).toBeUndefined(); // no X curve
    expect(cleanDist2Extra({ xBoxAt: -1 }).xBoxAt).toBeUndefined();
    expect(cleanDist2Extra({ xBoxAt: 1.5 }).xBoxAt).toBeUndefined();
    expect(cleanDist2Extra({ xBoxAt: 2 }).xBoxAt).toBe(2);
  });
});
