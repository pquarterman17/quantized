// A batch over several worksheets binds every worksheet after the first to the FIRST one's X / Y / error columns by
// name and unit (the Curve Fit / peak batches used to analyse each worksheet's default first channel: the noise
// column, a kilocounts column, a resistance).

import { describe, expect, it } from "vitest";

import { captureAnalysisSelection, resolveAnalysisSelection } from "./analysisSelection";
import { bindSelectionItems, itemColumnsText } from "./analysisSelectionBind";
import type { Dataset } from "./types";

const sheet = (id: string, x: [string, string], cols: [string, string][]): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [0, 1, 2], values: [0, 1, 2].map(() => cols.map(() => 1)), labels: cols.map((c) => c[0]), units: cols.map((c) => c[1]), metadata: { x_column_name: x[0], x_column_unit: x[1] } },
});
const A = sheet("a", ["x", "mm"], [["signal", "cts"]]);
const B = sheet("b", ["x", "mm"], [["noise", "cts"], ["signal", "cts"]]);
const C = sheet("c", ["x", "cm"], [["signal", "kcts"]]);
const D = sheet("d", ["T", "K"], [["R", "ohm"]]);
const E = sheet("e", ["x", "mm"], [["signal", "cts"], ["Signal", "cts"]]);
const ALL = [A, B, C, D, E];
const capture = (ds: Dataset[]) => bindSelectionItems(captureAnalysisSelection({ datasets: ds, activeId: "a", selectedIds: ds.map((d) => d.id), xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, selection: null, range: null }, "library"), ds, "name");

describe("a batch selection binds other worksheets by name and unit", () => {
  const sel = capture(ALL);
  const item = (id: string) => sel.items.find((i) => i.datasetId === id)!;

  it("the noise-first sheet reads its signal column, the first sheet is untouched", () => {
    expect(item("a")).not.toHaveProperty("columnBinding");
    expect(item("b").yKeys).toEqual([1]);
    expect(itemColumnsText(item("b"), B)).toBe("X x (mm); Y signal (cts)");
  });

  it("another unit, another name or a doubled column is listed with the reason and not analysed", () => {
    const { items, issues } = resolveAnalysisSelection(sel, ALL);
    expect(items.map((i) => i.selection.datasetId)).toEqual(["a", "b"]);
    const why = (id: string) => issues.find((i) => i.datasetId === id)?.message;
    expect(why("c")).toContain("needs signal (cts); this sheet has signal (kcts)");
    expect(why("d")).toContain("needs signal (cts); this sheet has T (K), R (ohm)");
    expect(why("e")).toContain("“signal” 2 times (columns 1, 2)");
    expect(issues.every((i) => i.severity === "error")).toBe(true);
  });

  it("an X in another unit refuses too", () => {
    const f = sheet("f", ["x", "cm"], [["signal", "cts"]]);
    expect(resolveAnalysisSelection(capture([A, f]), [A, f]).issues[0]!.message).toContain("needs X column x (mm); this sheet has X column x (cm)");
  });
});

describe("Match columns by position", () => {
  it("takes the first sheet's positions, names not compared, units still compared; says so in the selection", () => {
    const sel = bindSelectionItems(capture([A, D, C]), [A, D, C], "position");
    expect(sel.matchBy).toBe("position");
    const issues = resolveAnalysisSelection(sel, [A, D, C]).issues;
    // D is T (K) / R (ohm): X unit K is not mm, so even by position it is refused on units.
    expect(issues.find((i) => i.datasetId === "d")!.message).toContain("needs X column x (mm); this sheet has X column T (K)");
    expect(issues.find((i) => i.datasetId === "c")!.message).toContain("kcts");
    const renamed = sheet("g", ["T", "mm"], [["R", "cts"]]);
    expect(resolveAnalysisSelection(bindSelectionItems(capture([A, renamed]), [A, renamed], "position"), [A, renamed]).items).toHaveLength(2);
  });
});

describe("what the user or a saved result recorded is kept", () => {
  it("a column picked by hand is never re-bound", () => {
    const sel = capture([A, B]);
    const byHand = { ...sel, items: sel.items.map((i) => (i.datasetId === "b" ? { ...i, yKeys: [0], columnBinding: { by: "user" as const } } : i)) };
    expect(bindSelectionItems(byHand, [A, B], "name").items[1]!.yKeys).toEqual([0]);
  });

  it("a saved result's selection reopens with exactly the columns it recorded", () => {
    const sel = { ...capture([A, B]), source: "result-rerun" as const };
    const recorded = { ...sel, items: sel.items.map((i) => (i.datasetId === "b" ? { ...i, yKeys: [0] } : i)) };
    expect(bindSelectionItems(recorded, [A, B], "name")).toBe(recorded);
  });
});

describe("an error column the other worksheet lacks is said per worksheet", () => {
  const withErr = (id: string, cols: [string, string][]) => sheet(id, ["x", "mm"], cols);
  const R = withErr("r", [["signal", "cts"], ["err", "cts"]]);
  const noErr = withErr("n", [["signal", "cts"]]);
  const otherUnit = withErr("u", [["signal", "cts"], ["err", "kcts"]]);
  const own = { ...withErr("o", [["signal", "cts"], ["sigma", "cts"]]), errorRoles: [{ channel: 1, target: 0, axis: "y" as const, side: "both" as const }] };
  const sel = bindSelectionItems(captureAnalysisSelection({ datasets: [R, noErr, otherUnit, own], activeId: "r", selectedIds: ["r", "n", "u", "o"], xKey: null, yKeys: [0], seriesOrder: null, errKeys: { 0: 1 }, selection: null, range: null }, "library"), [R, noErr, otherUnit, own], "name");
  const issues = resolveAnalysisSelection(sel, [R, noErr, otherUnit, own]).issues;
  const note = (id: string) => issues.find((i) => i.datasetId === id && i.severity === "warning")?.message;

  it("no error column: fitted without weights; another unit: the same, with the reason", () => {
    expect(note("n")).toContain("no error column “err”");
    expect(note("n")).toContain("fitted without weights");
    expect(note("u")).toContain("needs err (cts); this sheet has err (kcts)");
  });

  it("a worksheet's own error roles are used, and said", () => {
    expect(note("o")).toContain("used its own error column “sigma”");
  });
});
