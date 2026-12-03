import { describe, expect, it } from "vitest";
import wire from "../../../../tests/fixtures/wire/stat_page_marks.json";
import { statAxisSeed } from "../../lib/originStatAxes";
import { sanitizeStatPicks } from "../../lib/plotviewSanitize";
import { cleanDist2Extra, mergeDist2Extra } from "../../lib/statDist2Extra";
import type { DataStruct, Dataset } from "../../lib/types";
import { drawPageMarks, starFraction } from "./statDrawPageMarks";
import { withLiveText } from "./statLiveText";
import { OVERPRINT_NOTE, bracketsOf, pageMarksWire, starsNoteOf, starsOf } from "./statPageMarks";
import type { StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";

const LETTERS = ["B", "C", "D", "E", "F", "G"];
const COM = Object.fromEntries(LETTERS.map((l, i) => [l, ["1", "1", "2", "2", "3", "3"][i]]));
const RULE = {
  labelRow: "comments" as const, groupRow: "comments" as const, legendLabels: ["5 m", "15 m"],
  legendBind: { ds: "d1", cols: LETTERS, levels: [0, 1, 0, 1, 0, 1] },
};
const NOTES = [{ x: 1.5, y: 3.4, text: "***", anchor: "bc" as const }, { x: 4.01, y: -0.4, text: "*", anchor: "tc" as const }];
const STARS = { ds: "d1", cols: LETTERS, notes: NOTES };

function dataset(comments: Record<string, string> = COM): DataStruct {
  return { time: [0, 1], values: LETTERS.map(() => [1, 2]), labels: LETTERS, units: LETTERS.map(() => ""),
    metadata: { origin_column_names: LETTERS, column_comments: comments } } as unknown as DataStruct;
}
const axes = (chans: number[], n: Record<number, number> = {}) =>
  ({ flat: { slots: chans.map((c) => ({ key: `ch:${c}`, n: n[c] ?? 5, label: String(c), group: 0 })) } }) as unknown as LevelAxes;
const box = (count: number, extra: object = {}) =>
  ({ mode: "box", boxes: Array.from({ length: count }, (_, i) => ({ label: `c${i}`, n: 5, whislo: 0, q1: 1, med: 2, q3: 3, whishi: 4, mean: 2, fliers: [] })), valueLabel: "v", groupLabel: "channel", ...extra }) as unknown as StatDrawData;
type Marked = StatDrawData & { pageMarks?: { legend: { label: string; level: number }[] | null; legendNote?: string | null; stars: unknown[]; note: string | null; slots: number }; comparisons?: unknown };
const run = (chans: number[], live: object = { ...RULE, stars: STARS }, d = dataset(), n: Record<number, number> = {}, id = "d1") =>
  withLiveText(box(chans.filter((c) => (n[c] ?? 5) > 0).length), d, axes(chans, n), live, id) as Marked;

describe("the page's colour legend names COLUMNS (bound to their entries), and every box takes its own column's colour", () => {
  const levels = (d: Marked) => (d as unknown as { colorLevels?: number[] }).colorLevels;
  const ENTRIES = [{ label: "5 m", level: 0 }, { label: "15 m", level: 1 }];
  it("is drawn on the page's own columns, each box coloured by its column's entry", () => {
    const d = run([0, 1, 2, 3, 4, 5]);
    expect(d.pageMarks?.legend).toEqual(ENTRIES);
    expect(levels(d)).toEqual([0, 1, 0, 1, 0, 1]);
  });
  it("stays TRUE when the columns are reversed or two columns of every clip are swapped: colours follow the data", () => {
    const rev = run([5, 4, 3, 2, 1, 0]);
    expect(levels(rev)).toEqual([1, 0, 1, 0, 1, 0]); // column G (the "15 m" data) is still colour 1, now first
    expect(rev.pageMarks?.legend).toEqual(ENTRIES);
    const swapped = run([1, 0, 3, 2, 5, 4]);
    expect(levels(swapped)).toEqual([1, 0, 1, 0, 1, 0]);
    expect(swapped.pageMarks?.legend).toEqual(ENTRIES);
  });
  it("stays drawn when a column or a whole clip is dropped (the other columns keep their colours)", () => {
    expect(levels(run([1, 2, 3, 4, 5]))).toEqual([1, 0, 1, 0, 1]); // the first column dropped
    expect(run([1, 2, 3, 4, 5]).pageMarks?.legend).toEqual(ENTRIES);
    expect(levels(run([2, 3, 4, 5]))).toEqual([0, 1, 0, 1]); // clip 1 gone
    expect(run([2, 3, 4, 5]).pageMarks?.legend).toEqual(ENTRIES);
  });
  it("keeps the colours of the other columns when one column is EMPTY", () => {
    const slots = [0, 1, 2, 3, 4, 5].map((c) => ({ key: `ch:${c}`, group: c === 1 ? null : c < 1 ? 0 : c - 1, n: c === 1 ? 0 : 5, label: "" }));
    const d = withLiveText(box(5, { slots }), dataset(), axes([0, 1, 2, 3, 4, 5], { 1: 0 }), RULE, "d1") as Marked;
    expect(levels(d)).toEqual([0, 0, 1, 0, 1]);
    expect(d.pageMarks?.legend).toEqual(ENTRIES);
  });
  it("is NOT drawn for another sheet with the same column names, an unbound column or a colour-by pick, and says why", () => {
    const other = run([0, 1, 2, 3, 4, 5], RULE, dataset(), {}, "another-sheet");
    expect(other.pageMarks?.legend ?? null).toBeNull();
    expect(other.pageMarks?.legendNote).toMatch(/another dataset/);
    expect(levels(other)).toEqual([0, 1, 0, 1, 0, 1]); // the comments' places stand, as before the binding
    const unbound = run([0, 1, 2, 3, 4, 5, 6], RULE, dataset(), {});
    expect(unbound.pageMarks?.legend ?? null).toBeNull();
    expect(unbound.pageMarks?.legendNote).toMatch(/not one the page plotted/);
    const pick = withLiveText(box(6, { colorLevels: [0, 0, 0, 0, 0, 0] }), dataset(), axes([0, 1, 2, 3, 4, 5]), RULE, "d1") as Marked;
    expect(pick.pageMarks?.legend ?? null).toBeNull();
    expect(pick.pageMarks?.legendNote).toMatch(/colour-by pick/);
    expect(levels(pick)).toEqual([0, 0, 0, 0, 0, 0]); // the pick wins
  });
  it("follows a column the WORKSHEET deletes, moves or inserts: the binding is the short name, not the place", () => {
    const named = (names: string[]) => ({ ...dataset(), labels: names, metadata: { origin_column_names: names, column_comments: COM } }) as unknown as DataStruct;
    const deleted = run([0, 1, 2, 3, 4], undefined, named(["C", "D", "E", "F", "G"])); // column B is gone: C is channel 0 now
    expect(levels(deleted)).toEqual([1, 0, 1, 0, 1]);
    expect(deleted.pageMarks?.legend).toEqual(ENTRIES);
    expect(deleted.pageMarks?.stars).toEqual([]);
    const moved = run([0, 1, 2, 3, 4, 5], undefined, named(["G", "B", "C", "D", "E", "F"])); // G moved to the front
    expect(levels(moved)).toEqual([1, 0, 1, 0, 1, 0]);
    expect(moved.pageMarks?.legend).toEqual(ENTRIES);
    expect(moved.pageMarks?.stars).toEqual([]); // the same six columns in another order: a star would stand over another pair
    const inserted = run([0, 1, 2, 3, 4, 5, 6], undefined, named(["H", ...LETTERS]));
    expect(inserted.pageMarks?.legend ?? null).toBeNull();
    expect(inserted.pageMarks?.stars).toEqual([]);
    const back = run([1, 2, 3, 4, 5, 6], undefined, named(["H", ...LETTERS])); // the new column is not plotted
    expect(levels(back)).toEqual([0, 1, 0, 1, 0, 1]);
    expect(back.pageMarks?.stars).toHaveLength(2);
  });
  it("says so under a group-by pick, and a page with no binding says nothing", () => {
    const grouped = { flat: { slots: [{ key: "1", n: 5 }, { key: "2", n: 5 }] } } as unknown as LevelAxes;
    const g = withLiveText(box(2), dataset(), grouped, RULE, "d1") as Marked;
    expect(g.pageMarks?.legendNote).toMatch(/not one box per column/);
    const none = withLiveText(box(6), dataset(), axes([0, 1, 2, 3, 4, 5]), { labelRow: "comments", legendLabels: ["a", "b"] }, "d1") as Marked;
    expect(none.pageMarks?.legend ?? null).toBeNull();
    expect(none.pageMarks?.legendNote ?? null).toBeNull();
  });
  it("goes in the corner that covers neither a star nor a box, the same one the export asks for", async () => {
    const { legendCorner } = await import("./statPageMarks");
    const d = run([0, 1, 2, 3, 4, 5], { ...RULE, stars: { ds: "d1", cols: LETTERS, notes: [{ x: 0.8, y: 9.5, text: "***", anchor: "bc" as const }] } }) as unknown as Parameters<typeof legendCorner>[0];
    expect(legendCorner(d, [0, 10])).not.toBe("upper left"); // the star stands there
    expect(pageMarksWire(d as never, [0, 10]).legend_loc).toBe(legendCorner(d, [0, 10]));
    const free = run([0, 1, 2, 3, 4, 5]) as unknown as Parameters<typeof legendCorner>[0];
    expect(legendCorner(free, [-1, 11])).toBe("upper left"); // no star near it
    expect(legendCorner(free, null)).toBe("upper left");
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
    expect(w).toEqual({ color_legend: ["5 m", "15 m"], legend_loc: "upper left", page_stars: NOTES });
    expect(pageMarksWire(run([5, 4, 3, 2, 1, 0], { ...RULE, stars: STARS }))).toEqual({ color_legend: ["5 m", "15 m"], legend_loc: "upper left" });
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
    expect(e).toMatchObject({ legendLabels: ["5 m", "15 m"], legendBind: { ds: "d1", cols: LETTERS, levels: [0, 1, 0, 1, 0, 1] }, stars: { ds: "d1", cols: LETTERS, notes: NOTES } }); // other text and an anchorless note stay listed
  });
  it("carries the page's visible brackets into the star set, bound with it", () => {
    const brackets = [{ x1: 1.2, y1: 3.1, x2: 2, y2: 3.1, bar: 3.6 }];
    const e = statAxisSeed(fig({ stat_brackets: brackets }), "box", undefined, ds).dist2Extra;
    expect(e?.stars?.brackets).toEqual(brackets);
    expect(statAxisSeed(fig({ stat_boxes_at_k: undefined, stat_brackets: brackets }), "box", undefined, ds).dist2Extra?.stars).toBeUndefined();
  });
  it("binds no legend when a run is not as long as the entries list or a curve has no comment", () => {
    const three = { ...(fig() as object), legend_labels: ["a", "b", "c"] } as never;
    expect(statAxisSeed(three, "box", undefined, ds).dist2Extra?.legendBind).toBeUndefined(); // runs of 2 against 3 entries
    const lone = { ...(ds as object), data: { ...ds.data, metadata: { ...(ds.data.metadata as object), column_comments: { ...COM, D: "" } } } } as unknown as Dataset;
    expect(statAxisSeed(fig(), "box", undefined, lone).dist2Extra?.legendBind).toBeUndefined();
    expect(cleanDist2Extra({ legendLabels: ["a", "b"], legendBind: { ds: "d1", cols: ["B", "C"], levels: [0, 2] } }).legendBind).toBeUndefined(); // level past the entries
    expect(cleanDist2Extra({ legendLabels: ["a", "b"], legendBind: { ds: "d1", cols: ["B", "B"], levels: [0, 1] } }).legendBind).toBeUndefined(); // a column twice
    expect(cleanDist2Extra({ legendBind: { ds: "d1", cols: ["B", "C"], levels: [0, 1] } }).legendBind).toBeUndefined(); // no entries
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
    expect(cleanDist2Extra({ stars: { ...STARS, cols: ["B"] } }).stars).toBeUndefined();
    expect(cleanDist2Extra({ stars: { ...STARS, cols: Array.from({ length: 201 }, (_, i) => `C${i}`) } }).stars).toBeUndefined();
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
  it("is seeded with the dataset, its place and the columns it stood between, and a star set names the X column too", () => {
    expect(statAxisSeed(fig(["A", "B", "C"]), "box", undefined, ds).dist2Extra?.xBox).toEqual({ ds: "d1", x: "A", at: 0, left: null, right: "B" });
    expect(statAxisSeed(fig(["B", "A", "C"]), "box", undefined, ds).dist2Extra?.xBox).toEqual({ ds: "d1", x: "A", at: 1, left: "B", right: "C" });
    expect(statAxisSeed(fig(["B", "C", "A"]), "box", undefined, ds).dist2Extra?.xBox).toEqual({ ds: "d1", x: "A", at: 2, left: "C", right: null });
    const e = statAxisSeed(fig(["A", "B", "C"], { stat_boxes_at_k: true, annotation_marks: [{ text: "***", x: 1.5, y: 2, anchor: "bc" }] }), "box", undefined, ds).dist2Extra;
    expect(e?.stars?.cols).toEqual(["A", "B", "C"]);
  });
  it("is not seeded for another kind, a missing column, a repeated column or no X curve", () => {
    expect(statAxisSeed(fig(["A", "B", "C"]), "histogram", undefined, ds).dist2Extra?.xBox).toBeUndefined();
    expect(statAxisSeed(fig(["A", "B", "Z"]), "box", undefined, ds).dist2Extra?.xBox).toBeUndefined();
    expect(statAxisSeed(fig(["A", "A", "B"]), "box", undefined, ds).dist2Extra?.xBox).toBeUndefined();
    expect(statAxisSeed(fig(["B", "C"]), "box", undefined, ds).dist2Extra?.xBox).toBeUndefined(); // no X curve
    expect(cleanDist2Extra({ xBox: { ds: "d1", x: "A", at: -1, left: null, right: "B" } }).xBox).toBeUndefined();
    expect(cleanDist2Extra({ xBox: { ds: "", x: "A", at: 0, left: null, right: "B" } }).xBox).toBeUndefined();
    expect(cleanDist2Extra({ xBox: { ds: "d1", x: "A", at: 1.5, left: null, right: "B" } }).xBox).toBeUndefined();
    expect(cleanDist2Extra({ xBox: { ds: "d1", x: "A", at: 0, left: 3, right: "B" } }).xBox).toBeUndefined();
    expect(cleanDist2Extra({ xBoxHidden: true }).xBoxHidden).toBeUndefined(); // nothing to hide
  });
  it("is drawn only for its dataset and the columns it stood between, and the user can take it out", async () => {
    const { withXBox } = await import("./statXColumnBox");
    const META = { origin_column_names: ["B", "C", "D"], x_column_name: "A" };
    const x = { ds: "d1", x: "A", at: 0, left: null, right: "B" };
    expect(withXBox([0, 1], "box", { xBox: x }, "d1", META)).toEqual([-1, 0, 1]);
    expect(withXBox([0, 1], "box", { xBox: x }, "another-sheet", META)).toEqual([0, 1]); // another dataset in the window
    expect(withXBox([1], "box", { xBox: x }, "d1", META)).toEqual([1]); // other picked Y columns
    expect(withXBox([2, 0], "box", { xBox: x }, "d1", META)).toEqual([2, 0]);
    expect(withXBox([0, 1], "box", { xBox: x, xBoxHidden: true }, "d1", META)).toEqual([0, 1]); // taken out
    expect(withXBox([0, 1], "histogram", { xBox: x }, "d1", META)).toEqual([0, 1]);
    expect(withXBox([-1, 0], "box", { xBox: x }, "d1", META)).toEqual([-1, 0]); // never twice
    const mid = { ds: "d1", x: "A", at: 1, left: "B", right: "C" };
    expect(withXBox([0, 1], "box", { xBox: mid }, "d1", META)).toEqual([0, -1, 1]);
    expect(withXBox([0, 2], "box", { xBox: mid }, "d1", META)).toEqual([0, 2]);
    expect(withXBox([], "box", { xBox: { ds: "d1", x: "A", at: 5, left: null, right: null } }, "d1", META)).toEqual([]);
    // the worksheet moved a column, or "Set As X" made another one X
    expect(withXBox([0, 1], "box", { xBox: x }, "d1", { ...META, origin_column_names: ["C", "B", "D"] })).toEqual([0, 1]);
    expect(withXBox([1, 0], "box", { xBox: x }, "d1", { ...META, origin_column_names: ["C", "B", "D"] })).toEqual([-1, 1, 0]);
    expect(withXBox([0, 1], "box", { xBox: x }, "d1", { ...META, x_column_name: "D" })).toEqual([0, 1]);
  });
});

describe("the page's brackets belong to the stars' binding, switch and notice", () => {
  const BR = [{ x1: 1.2, y1: 3.1, x2: 2.0, y2: 3.1, bar: 3.6 }, { x1: 4.2, y1: -0.1, x2: 5.8, y2: -0.1, bar: -0.4 }];
  const live = { ...RULE, stars: { ...STARS, brackets: BR } };
  const marks = (d: Marked) => (d.pageMarks as unknown as { brackets: unknown[] }).brackets;
  it("are drawn on the saved columns in the saved order, with the stars", () => {
    const d = run([0, 1, 2, 3, 4, 5], live);
    expect(marks(d)).toEqual(BR);
    expect(d.pageMarks?.stars).toEqual(NOTES);
  });
  it("disappear with the stars: another order, a dropped column, another dataset, hidden, a column with no data", () => {
    for (const chans of [[5, 4, 3, 2, 1, 0], [1, 0, 2, 3, 4, 5], [1, 2, 3, 4, 5]]) expect(marks(run(chans, live))).toEqual([]);
    expect(marks(run([0, 1, 2, 3, 4, 5], live, dataset(), {}, "another-sheet"))).toEqual([]);
    expect(marks(run([0, 1, 2, 3, 4, 5], { ...live, starsHidden: true }))).toEqual([]);
    expect(marks(run([0, 1, 2, 3, 4, 5], live, dataset(), { 2: 0 }))).toEqual([]);
  });
  it("are kept by the cleaner only on the box axis, finite and wide, and a set of brackets alone is a set", () => {
    const ok = cleanDist2Extra({ stars: { ds: "d1", cols: LETTERS, notes: [], brackets: BR } }).stars;
    expect(ok?.brackets).toEqual(BR);
    expect(ok?.notes).toEqual([]);
    const bad = (b: object) => cleanDist2Extra({ stars: { ds: "d1", cols: LETTERS, notes: [], brackets: [b] } }).stars;
    expect(bad({ ...BR[0], x1: 0.2 })).toBeUndefined(); // off the box axis
    expect(bad({ ...BR[0], x2: 7.2 })).toBeUndefined();
    expect(bad({ ...BR[0], x2: BR[0].x1 })).toBeUndefined(); // no width
    expect(bad({ ...BR[0], bar: Number.NaN })).toBeUndefined();
    expect(bad({ ...BR[0], y1: "3" })).toBeUndefined();
  });
  it("give way to the stage's own comparisons, with the notice, and go on the export request as drawn", () => {
    const d = run([0, 1, 2, 3, 4, 5], live);
    expect(pageMarksWire(d, [-1, 11]).page_brackets).toEqual(BR);
    const cmp = { ...d, comparisons: { note: "n", brackets: [{ a: 0, b: 1, y: 5, label: "*" }], letters: [], tick: 0.1, top: 6 } } as never;
    expect(bracketsOf(cmp)).toEqual([]);
    expect(pageMarksWire(cmp, [-1, 11]).page_brackets).toBeUndefined();
    expect(starsNoteOf(cmp, {}, false)).toBe(OVERPRINT_NOTE);
    expect(pageMarksWire(run([5, 4, 3, 2, 1, 0], live), [-1, 11]).page_brackets).toBeUndefined();
  });
  it("are painted as two arms to the bar and the bar, at the box axis, and skipped when an end is off the value axis", () => {
    const paths: number[][][] = [];
    const ctx = {
      save() {}, restore() {}, fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 20 }),
      textAlign: "", textBaseline: "", font: "", fillStyle: "", strokeStyle: "", lineWidth: 1,
      beginPath() { paths.push([]); }, moveTo(x: number, y: number) { paths.at(-1)?.push([x, y]); }, lineTo(x: number, y: number) { paths.at(-1)?.push([x, y]); }, stroke() {},
    } as unknown as CanvasRenderingContext2D;
    const rect = { x: 100, y: 20, w: 600, h: 300 };
    const vy = (v: number) => 320 - ((v + 1) / 12) * 300;
    const px = (x: number) => 100 + ((x - 0.5) / 6) * 600;
    drawPageMarks(ctx, rect, run([0, 1, 2, 3, 4, 5], live) as never, vy, [-1, 11], "#000");
    expect(paths).toHaveLength(2);
    expect(paths[0]).toEqual([[px(1.2), vy(3.1)], [px(1.2), vy(3.6)], [px(2), vy(3.6)], [px(2), vy(3.1)]]);
    paths.length = 0;
    drawPageMarks(ctx, rect, run([0, 1, 2, 3, 4, 5], live) as never, vy, [0, 11], "#000"); // the second bracket's bar is below 0
    expect(paths).toHaveLength(1);
  });
});
