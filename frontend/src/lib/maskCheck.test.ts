// The mask sidecar's seal (lib/maskCheck.ts): a project saved by this release and edited by v0.46.0, which keeps the
// sidecar but does not move it with the rows, must never come back with a masked cell showing a NEIGHBOUR's number.
// The "older release" is simulated exactly as it acts: the rows of the saved JSON change, the sidecar does not.

import { describe, expect, it } from "vitest";

import { allMasked, hiddenRowSet, maskedCount, maskedValue, withHiddenRows, withMask } from "./cellMask";
import type { DataStruct, Dataset } from "./types";
import { parseWorkspace } from "./workspace";
import { serializeWorkspace } from "./workspaceSerialize";

const VIEWPORT = { width: 1200, height: 800 };
const N = 12;
const base = (): DataStruct => ({
  time: Array.from({ length: N }, (_, i) => i + 1),
  values: Array.from({ length: N }, (_, i) => [100 + i, 200 + i]),
  labels: ["Y", "Z"],
  units: ["", ""],
  metadata: {},
});
const dsOf = (data: DataStruct): Dataset => ({ id: "d", name: "run.csv", data });
const masked = () => withMask(base(), [5, 6, 7, 8, 9, 10].map((row) => ({ row, col: 0 })), true, 2).data;

type Wire = { time: unknown[]; values: unknown[][]; metadata: Record<string, unknown> };
const saved = (data: DataStruct) => JSON.parse(serializeWorkspace({ datasets: [dsOf(data)] })) as { datasets: { data: Wire }[] };
const load = (doc: unknown) => parseWorkspace(JSON.stringify(doc), VIEWPORT);

describe("a project saved and read by this release", () => {
  it("round trips unchanged: every mask, hidden row and number", () => {
    const m = withHiddenRows(masked(), [1, 2], true);
    const back = load(saved(m));
    const d = back.datasets[0].data;
    expect(allMasked(d).map((c) => [c.row, maskedValue(d, c.row, c.col)])).toEqual([5, 6, 7, 8, 9, 10].map((r) => [r, 100 + r]));
    expect([...hiddenRowSet(d.metadata)]).toEqual([1, 2]);
    expect(back.migrationWarnings.filter((w) => /masked|hidden/.test(w))).toEqual([]);
    expect(Object.keys(d.metadata)).not.toContain("__quantized_masked_cells_check"); // the check is not kept in memory
  });

  it("writes the check beside the sidecar, and none without a sidecar", () => {
    expect(Object.keys(saved(masked()).datasets[0].data.metadata).sort()).toEqual(["__quantized_masked_cells", "__quantized_masked_cells_check"]);
    expect(saved(base()).datasets[0].data.metadata).toEqual({});
  });

  it("a number written over a masked cell is dropped when saved, and the others keep their masks", () => {
    const m = masked();
    const pasted: DataStruct = { ...m, values: m.values.map((r, i) => (i === 7 ? [999, r[1]] : r)) };
    const d = load(saved(pasted)).datasets[0].data;
    expect(maskedValue(d, 7, 0)).toBeUndefined();
    expect(d.values[7][0]).toBe(999);
    expect(maskedCount(d)).toBe(5);
    expect(maskedValue(d, 8, 0)).toBe(108);
  });
});

describe("an older release's edit that MOVES rows drops the sidecar, with a warning", () => {
  const edited = (edit: (w: Wire) => void) => {
    const doc = saved(masked());
    edit(doc.datasets[0].data);
    return load(doc);
  };
  const dropped = (back: ReturnType<typeof load>) => {
    const d = back.datasets[0].data;
    expect(maskedCount(d)).toBe(0);
    expect(Object.keys(d.metadata)).not.toContain("__quantized_masked_cells");
    expect(back.migrationWarnings.some((w) => /Sheet "run.csv": the numbers of 6 masked cells were dropped, because the rows were changed in an older version/.test(w))).toBe(true);
    expect(d.values.slice(4, 10).map((r) => r[0]).every((v) => Number.isNaN(v) || typeof v === "number")).toBe(true); // the cells stay as that release left them
  };

  it("deleting a row (row 2 of the sheet)", () => dropped(edited((w) => { w.time.splice(1, 1); w.values.splice(1, 1); })));
  it("inserting a row at the top", () => dropped(edited((w) => { w.time.unshift(0); w.values.unshift([0, 0]); })));
  it("sorting the rows descending", () => dropped(edited((w) => { w.time.reverse(); w.values.reverse(); })));

  it("the wrong-number case itself: the neighbour's number is never restored", () => {
    const back = edited((w) => { w.time.splice(1, 1); w.values.splice(1, 1); });
    const d = back.datasets[0].data;
    for (let r = 0; r < d.values.length; r++) expect(maskedValue(d, r, 0)).toBeUndefined();
  });

  it("hidden rows alone are shown again, with their own sentence", () => {
    const doc = saved(withHiddenRows(base(), [3], true));
    doc.datasets[0].data.time.splice(0, 1);
    doc.datasets[0].data.values.splice(0, 1);
    const back = load(doc);
    expect(hiddenRowSet(back.datasets[0].data.metadata).size).toBe(0);
    expect(back.migrationWarnings.some((w) => /hidden rows were shown again, because the rows were changed in an older version/.test(w))).toBe(true);
  });

  it("a sidecar with no check at all (written by anything else) is dropped too", () => {
    const doc = saved(masked());
    delete doc.datasets[0].data.metadata["__quantized_masked_cells_check"];
    dropped(load(doc));
  });
});

describe("an older release's edit that moves no row keeps the masks", () => {
  it("another column's number and a title", () => {
    const doc = saved(masked());
    const w = doc.datasets[0].data;
    w.values[2][1] = 777; // column Z, a row that is not masked
    w.values[11][1] = 888;
    (doc.datasets[0] as unknown as { name: string }).name = "renamed.csv";
    const back = load(doc);
    const d = back.datasets[0].data;
    expect(maskedCount(d)).toBe(6);
    expect(maskedValue(d, 5, 0)).toBe(105);
    expect(d.values[2][1]).toBe(777);
    expect(back.migrationWarnings.filter((x) => /masked/.test(x))).toEqual([]);
  });
});

describe("edge shapes", () => {
  it("a fully masked column in a sorted sheet", () => {
    const all = withMask(base(), Array.from({ length: N }, (_, row) => ({ row, col: 0 })), true, 2).data;
    const doc = saved(all);
    expect(maskedCount(load(doc).datasets[0].data)).toBe(N);
    const w = doc.datasets[0].data;
    w.time.reverse();
    w.values.reverse(); // every Y cell is blank either way: only the row order tells it moved
    expect(maskedCount(load(doc).datasets[0].data)).toBe(0);
  });

  it("an in-memory sort by this release keeps the masks (the sidecar moves with its rows) and re-seals", () => {
    const m = masked();
    const order = [...Array(N).keys()].reverse();
    const sorted: DataStruct = {
      ...m,
      time: order.map((r) => m.time[r]),
      values: order.map((r) => m.values[r]),
      metadata: { ...m.metadata, __quantized_masked_cells: { 0: order.map((r) => (m.metadata.__quantized_masked_cells as Record<string, (number | "")[]>)["0"][r] ?? "") } },
    };
    const d = load(saved(sorted)).datasets[0].data;
    expect(maskedCount(d)).toBe(6);
    expect(maskedValue(d, N - 1 - 5, 0)).toBe(105);
  });
});
