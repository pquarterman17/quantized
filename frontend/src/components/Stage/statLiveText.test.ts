import { describe, expect, it } from "vitest";
import { sanitizeStatPicks } from "../../lib/plotviewSanitize";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { axisStyleWire, cellTiers } from "../../lib/statMarks";
import { statAxisSeed } from "../../lib/originStatAxes";
import type { DataStruct } from "../../lib/types";
import { axisLabelsOf, axisStyleOf } from "./statDrawMarks";
import { fitCell, categoryAxisLayout } from "./statRenderAxes";
import { withLiveText } from "./statLiveText";
import type { StatDrawData } from "./statRender";
import type { LevelAxes } from "./statStageLevels";

const LETTERS = ["B", "C", "D", "E", "F", "G"];
const COMMENTS = ["1", "1", "2", "2", "3", "3"];
const RULE = { labelRow: "comments" as const, labelPrefix: "Clip ", groupRow: "comments" as const };

function dataset(comments: Record<string, string>, labels = LETTERS, letters = LETTERS): DataStruct {
  return { time: [0, 1], values: [letters.map(() => 1), letters.map(() => 2)], labels, units: letters.map(() => ""),
    metadata: { origin_column_names: letters, column_comments: comments } } as unknown as DataStruct;
}
const COM = Object.fromEntries(LETTERS.map((l, i) => [l, COMMENTS[i]]));
// the axes of a per-channel plot: one slot per channel, `n` its usable rows (0 = an empty column)
const axes = (chans: number[], n: Record<number, number> = {}) =>
  ({ flat: { slots: chans.map((c) => ({ key: `ch:${c}`, n: n[c] ?? 5, label: String(c), group: 0 })) } }) as unknown as LevelAxes;
const box = (count: number, extra: object = {}) =>
  ({ mode: "box", boxes: Array.from({ length: count }, (_, i) => ({ label: `c${i}` })), valueLabel: "v", groupLabel: "channel", ...extra }) as unknown as StatDrawData;
const tick = (d: StatDrawData | null) => (d as unknown as { tickText?: string[] }).tickText;
const run = (chans: number[], d = dataset(COM), n: Record<number, number> = {}, draw?: StatDrawData) =>
  withLiveText(draw ?? box(chans.filter((c) => (n[c] ?? 5) > 0).length), d, axes(chans, n), RULE) as StatDrawData & { tickText?: string[]; tickMerge?: boolean; colorLevels?: number[] };

describe("an Origin page's tick rule, read live off the drawn columns", () => {
  it("names the boxes by the prefix and the comments, merged where neighbours are equal, colours by place in the run", () => {
    const d = run([0, 1, 2, 3, 4, 5]);
    expect(d.tickText).toEqual(["Clip 1", "Clip 1", "Clip 2", "Clip 2", "Clip 3", "Clip 3"]);
    expect(d.tickMerge).toBe(true);
    expect(d.colorLevels).toEqual([0, 1, 0, 1, 0, 1]);
  });

  it("follows a REVERSED column order: the first boxes are the last columns' data and say so", () => {
    const d = run([5, 4, 3, 2, 1, 0]);
    expect(d.tickText).toEqual(["Clip 3", "Clip 3", "Clip 2", "Clip 2", "Clip 1", "Clip 1"]);
  });

  it("follows a SWAPPED pair and a REMOVED column, and the colour is the place among the drawn columns", () => {
    expect(run([1, 0, 2, 3, 4, 5]).tickText).toEqual(["Clip 1", "Clip 1", "Clip 2", "Clip 2", "Clip 3", "Clip 3"]);
    const dropped = run([1, 2, 3, 4, 5]);
    expect(dropped.tickText).toEqual(["Clip 1", "Clip 2", "Clip 2", "Clip 3", "Clip 3"]);
    expect(dropped.colorLevels).toEqual([0, 0, 1, 0, 1]); // the run of comment 1 now holds one drawn column
  });

  it("keeps an all-empty column's slot without shifting its neighbours' names", () => {
    const slots = [0, 1, 2, 3].map((c) => ({ key: `ch:${c}`, group: c === 1 ? null : c < 1 ? 0 : c - 1, n: c === 1 ? 0 : 5, label: "" }));
    const withEmpty = box(3, { slots });
    const d = withLiveText(withEmpty, dataset(COM), axes([0, 1, 2, 3], { 1: 0 }), RULE) as StatDrawData & { tickText?: string[]; colorLevels?: number[] };
    expect(d.tickText).toEqual(["Clip 1", "Clip 1", "Clip 2", "Clip 2"]); // slot 1 is the empty column's own text
    expect(axisLabelsOf(d)).toEqual(["Clip 1", "Clip 1", "Clip 2", "Clip 2"]);
    expect(d.colorLevels).toEqual([0, 0, 1]); // column 2 and 3 keep the colours they have beside a filled column 1
    const hidden = box(3, { slots: slots.filter((s) => s.group !== null) });
    expect(withLiveText(hidden, dataset(COM), axes([0, 1, 2, 3], { 1: 0 }), RULE)).toMatchObject({ tickText: ["Clip 1", "Clip 2", "Clip 2"] });
  });

  it("keeps the colours of a group whose FIRST column is empty", () => {
    const slots = [0, 1, 2, 3].map((c) => ({ key: `ch:${c}`, group: c === 2 ? null : c < 2 ? c : 2, n: c === 2 ? 0 : 5, label: "" }));
    const d = withLiveText(box(3, { slots }), dataset(COM), axes([0, 1, 2, 3], { 2: 0 }), RULE) as StatDrawData & { colorLevels?: number[] };
    expect(d.colorLevels).toEqual([0, 1, 1]); // the second box of Clip 2 keeps the second colour
  });

  it("names a single box too", () => {
    expect(run([3])).toMatchObject({ tickText: ["Clip 2"], tickMerge: false, colorLevels: [0] });
  });

  it("reads ANOTHER dataset's own comments, even with the same column names", () => {
    const other = dataset({ B: "x", C: "x", D: "y", E: "y", F: "z", G: "z" });
    expect(run([0, 1, 2, 3, 4, 5], other).tickText).toEqual(["Clip x", "Clip x", "Clip y", "Clip y", "Clip z", "Clip z"]);
    expect(run([0, 1, 2, 3, 4, 5], dataset({}))).not.toHaveProperty("tickText"); // no comments: the column names
  });

  it("gives column names for ALL when any drawn column has no text in the row, never a mixture", () => {
    const gap = dataset({ ...COM, D: "" });
    const d = run([0, 1, 2, 3, 4, 5], gap);
    expect(d).not.toHaveProperty("tickText");
    expect(d).not.toHaveProperty("colorLevels");
  });

  it("uses the long name only where it differs from the short name, and a renamed column shows its new name", () => {
    const named = dataset({}, ["a", "b", "D", "d", "e", "f"]);
    const live = withLiveText(box(6), named, axes([0, 1, 2, 3, 4, 5]), { labelRow: "long_name" });
    expect(live).not.toHaveProperty("tickText"); // D has no long name (its label is its short name)
    const all = dataset({}, ["a", "b", "c", "d", "e", "f"]);
    expect(tick(withLiveText(box(6), all, axes([0, 1, 2, 3, 4, 5]), { labelRow: "long_name", labelPrefix: "P " }))).toEqual(["P a", "P b", "P c", "P d", "P e", "P f"]);
  });

  it("leaves distinct names as plain tick labels: no merge, no tiers on the wire, the wrap-or-rotate fit applies", () => {
    const distinct = dataset({ B: "FedAvg", C: "D-FedGNN", D: "FedGraphfl", E: "FedSage", F: "FedGCN", G: "Ours" });
    const d = withLiveText(box(6), distinct, axes([0, 1, 2, 3, 4, 5]), { labelRow: "comments" }) as StatDrawData & { tickText?: string[]; tickMerge?: boolean };
    expect(d.tickText).toEqual(["FedAvg", "D-FedGNN", "FedGraphfl", "FedSage", "FedGCN", "Ours"]);
    expect(d.tickMerge).toBe(false);
    expect(axisStyleOf(d).cells).toBeNull();
    const wire = axisStyleWire({ labelRotation: 0, labelWrap: false } as never, d.tickText ?? [], null, axisStyleOf(d).cells);
    expect(wire.tiered).toBe(false);
    expect(wire.tiers).toBeUndefined();
    expect(wire.fit).toBe("auto");
  });

  it("is not applied under a group-by pick, on a draw that is not per-channel, or with another box count", () => {
    const grouped = { flat: { slots: [{ key: "a", n: 5 }, { key: "b", n: 5 }] } } as unknown as LevelAxes;
    expect(withLiveText(box(2), dataset(COM), grouped, RULE)).not.toHaveProperty("tickText");
    expect(withLiveText(box(5), dataset(COM), axes([0, 1, 2, 3, 4, 5]), RULE)).not.toHaveProperty("tickText");
    expect(withLiveText(box(6), dataset(COM), null, RULE)).not.toHaveProperty("tickText");
    expect(withLiveText(box(6, { colorLevels: [0, 0, 0, 0, 0, 0] }), dataset(COM), axes([0, 1, 2, 3, 4, 5]), RULE)).toMatchObject({ colorLevels: [0, 0, 0, 0, 0, 0] }); // a colour-by pick wins
  });
});

describe("merged cells", () => {
  it("make one outer run per run of equal neighbours with a blank inner tier", () => {
    const t = cellTiers(["Clip 1", "Clip 1", "Clip 2"]);
    expect(t.runs).toEqual([{ label: "Clip 1", first: 0, last: 1 }, { label: "Clip 2", first: 2, last: 2 }]);
    expect(t.inner).toEqual(["", "", ""]);
    const layout = categoryAxisLayout(["B", "C", "D"], { cells: ["Clip 1", "Clip 1", "Clip 2"] });
    expect(layout.fitCells).toBe(true);
    expect(layout.tiers?.map((r) => r.label)).toEqual(["Clip 1", "Clip 2"]);
    const wire = axisStyleWire({ labelRotation: 0, labelWrap: false } as never, ["B", "C", "D"], null, ["Clip 1", "Clip 1", "Clip 2"]);
    expect(wire.tiered).toBe(true);
    expect(wire.tiers).toEqual([["Clip 1", ""], ["Clip 1", ""], ["Clip 2", ""]]);
  });

  it("cut a text wider than its run with an ellipsis, and leave a text that fits", () => {
    expect(fitCell("Clip 1", 1000)).toBe("Clip 1");
    const cut = fitCell("A very long merged cell name", 40);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeLessThan("A very long merged cell name".length);
    expect(fitCell("x", 1)).toBe("x");
  });
});

describe("the saved rule", () => {
  it("is kept by the cleaner only when well formed", () => {
    expect(cleanDist2Extra({ labelRow: "comments", labelPrefix: "Clip ", groupRow: "comments" })).toEqual({ labelRow: "comments", labelPrefix: "Clip ", groupRow: "comments" });
    expect(cleanDist2Extra({ labelRow: "long_name" }).labelRow).toBe("long_name");
    expect(cleanDist2Extra({ labelRow: "units" }).labelRow).toBe("units");
    expect(cleanDist2Extra({ labelRow: "colour" }).labelRow).toBeUndefined();
    expect(cleanDist2Extra({ labelPrefix: "Clip " }).labelPrefix).toBeUndefined(); // a prefix needs a row
    expect(cleanDist2Extra({ labelRow: "comments", labelPrefix: "x".repeat(41) }).labelPrefix).toBeUndefined();
    expect(cleanDist2Extra({ groupRow: "units" }).groupRow).toBeUndefined();
    expect(cleanDist2Extra({ tickLabels: ["a", "b"], subPos: [0, 1] })).toEqual({}); // the copied lists are gone
  });

  it("survives a save and reopen (the view sanitizer, then the cleaner) and rides no copied text", () => {
    const picks = { mode: "box" as const, dist2Extra: { xTitle: " ", ...RULE } };
    const reopened = sanitizeStatPicks(JSON.parse(JSON.stringify(picks)));
    expect(cleanDist2Extra(reopened.dist2Extra)).toEqual({ xTitle: " ", ...RULE });
    expect(JSON.stringify(picks)).not.toMatch(/Clip [0-9]/); // the rule, never the text
  });

  it("is seeded on a box, violin and strip page and no other kind's", () => {
    const fig = { stat_label_row: "comments", stat_label_prefix: "Clip ", stat_group_row: "comments", x_title: "", y_title: "", y_from: 0, y_to: 1, y_log: false } as never;
    for (const mode of ["box", "violin", "strip"]) {
      expect(statAxisSeed(fig, mode, undefined).dist2Extra).toMatchObject({ labelRow: "comments", labelPrefix: "Clip ", groupRow: "comments" });
    }
    expect(statAxisSeed(fig, "histogram", undefined).dist2Extra?.labelRow).toBeUndefined();
    const bare = { stat_label_row: "long_name", x_title: "", y_title: "", y_from: 0, y_to: 1, y_log: false } as never;
    expect(statAxisSeed(bare, "box", undefined).dist2Extra).toEqual({ labelRow: "long_name" });
  });
});
